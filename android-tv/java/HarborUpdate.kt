package app.harbor

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.Executors

/**
 * Updates Pier from its own GitHub releases (src/lib/tv-update decides which).
 * Downloads one APK into app storage, checks it is this app signed with this
 * app's key, then hands it to PackageInstaller. The stick's storage is slow, so
 * every write is held to [RATE] bytes a second and done in small pieces.
 *
 * Only the app's own origin may talk to it, and it only ever fetches from
 * dynnx/pier-google-tv's release files.
 */
class HarborUpdate(private val activity: Activity, web: WebView) {
  private val app = activity.applicationContext
  private val main = Handler(Looper.getMainLooper())
  private val work = Executors.newSingleThreadExecutor { r ->
    Thread(r, "harbor-update").apply { isDaemon = true; priority = Thread.MIN_PRIORITY }
  }
  private val dir = File(app.filesDir, "updates")
  private var page: JavaScriptReplyProxy? = null
  @Volatile private var cancelled = false
  @Volatile private var busy = false
  @Volatile private var verified: File? = null
  private val action = "${app.packageName}.HARBOR_UPDATE_RESULT"

  private val result = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999)) {
        PackageInstaller.STATUS_PENDING_USER_ACTION -> {
          val confirm = confirmIntent(intent)
          if (confirm == null) {
            send(failed("install", "Android did not ask to confirm the update."))
            return
          }
          confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          runCatching { activity.startActivity(confirm) }
            .onSuccess { send(JSONObject().put("t", "confirm")) }
            .onFailure { send(failed("install", "$it")) }
        }
        PackageInstaller.STATUS_SUCCESS -> send(JSONObject().put("t", "installed"))
        else -> {
          val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "status $status"
          send(failed(if (status == PackageInstaller.STATUS_FAILURE_ABORTED) "aborted" else "install", message))
        }
      }
    }
  }

  init {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      WebViewCompat.addWebMessageListener(
        web,
        "HarborUpdate",
        setOf("http://tauri.localhost", "https://tauri.localhost"),
      ) { _, message, _, isMainFrame, reply ->
        val text = message.data
        if (isMainFrame && text != null) {
          page = reply
          runCatching { handle(JSONObject(text)) }.onFailure { send(failed("bad-request", "$it")) }
        }
      }
    }
    val filter = IntentFilter(action)
    if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(result, filter, Context.RECEIVER_NOT_EXPORTED)
    else app.registerReceiver(result, filter)
    // Whatever is left belongs to an update that installed or was given up on.
    work.execute { dir.listFiles()?.forEach { it.delete() } }
  }

  private fun handle(m: JSONObject) {
    when (m.getString("c")) {
      "info" -> send(info())
      "download" -> {
        if (busy) return send(failed("busy", "An update is already downloading."))
        val tag = m.getString("tag")
        val asset = m.getString("asset")
        if (!TAG.matches(tag) || asset !in ASSETS) return send(failed("bad-request", "Not a Pier release."))
        busy = true
        cancelled = false
        verified = null
        work.execute {
          try {
            download(tag, asset, m.optString("sha256"), m.optLong("size", -1))
          } finally {
            busy = false
          }
        }
      }
      "cancel" -> cancelled = true
      "install" -> install()
      "permission" -> openPermission()
    }
  }

  private fun installed(): PackageInfo = app.packageManager.getPackageInfo(app.packageName, signingFlags())

  private fun info(): JSONObject {
    val me = installed()
    val is64 = Process.is64Bit()
    val has64 = Build.SUPPORTED_64_BIT_ABIS.contains("arm64-v8a")
    val has32 = Build.SUPPORTED_32_BIT_ABIS.any { it.startsWith("armeabi") }
    // Keeps the build that is installed: a 32-bit Harbor on a 64-bit stick was
    // usually chosen because the 64-bit one needs more memory.
    val asset = when {
      is64 && has64 -> ASSET_64
      has32 -> ASSET_32
      else -> ASSET_64
    }
    return JSONObject().put("t", "info")
      .put("version", me.versionName ?: "")
      .put("code", versionCode(me))
      .put("asset", asset)
      .put("canInstall", canInstall())
  }

  private fun canInstall(): Boolean =
    Build.VERSION.SDK_INT < 26 || app.packageManager.canRequestPackageInstalls()

  private fun openPermission() {
    val asks = listOf(
      Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${app.packageName}")),
      Intent(Settings.ACTION_SECURITY_SETTINGS),
    )
    for (intent in asks) {
      if (runCatching { activity.startActivity(intent) }.isSuccess) {
        send(JSONObject().put("t", "permission"))
        return
      }
    }
    send(failed("permission", "This TV has no screen for allowing app installs."))
  }

  private fun download(tag: String, asset: String, sha256: String, size: Long) {
    dir.mkdirs()
    dir.listFiles()?.forEach { it.delete() }
    val need = if (size > 0) size * 2 + SPARE else SPARE * 4
    if (dir.usableSpace < need) return send(failed("space", "Not enough free space on this TV."))
    val file = File(dir, asset)
    val digest = MessageDigest.getInstance("SHA-256")
    val url = URL("https://github.com/dynnx/pier-google-tv/releases/download/$tag/$asset")
    val conn = url.openConnection() as HttpURLConnection
    try {
      conn.connectTimeout = 20_000
      conn.readTimeout = 30_000
      conn.setRequestProperty("User-Agent", "Harbor")
      if (conn.responseCode != 200) return send(failed("network", "GitHub answered ${conn.responseCode}."))
      val total = conn.contentLengthLong.takeIf { it > 0 } ?: size
      var done = 0L
      var told = 0L
      conn.inputStream.use { input ->
        FileOutputStream(file).use { out ->
          paced(input, out) { chunk, n ->
            digest.update(chunk, 0, n)
            done += n
            val now = SystemClock.elapsedRealtime()
            if (now - told >= 500) {
              told = now
              send(JSONObject().put("t", "progress").put("done", done).put("total", total))
            }
          }
          out.fd.sync()
        }
      }
      if (cancelled) {
        file.delete()
        return send(failed("cancelled", "Download stopped."))
      }
      if (total > 0 && done != total) {
        file.delete()
        return send(failed("network", "The download was cut short."))
      }
      val got = digest.digest().joinToString("") { "%02x".format(it) }
      val want = sha256.removePrefix("sha256:").lowercase()
      if (want.isNotEmpty() && want != got) {
        file.delete()
        return send(failed("corrupt", "The download does not match the release."))
      }
      val problem = check(file)
      if (problem != null) {
        file.delete()
        return send(failed("signature", problem))
      }
      verified = file
      send(JSONObject().put("t", "ready").put("canInstall", canInstall()))
    } catch (e: Exception) {
      file.delete()
      send(failed(if (cancelled) "cancelled" else "network", e.message ?: "$e"))
    } finally {
      conn.disconnect()
    }
  }

  /** Null when [file] is a newer or equal build of this same app, signed with this app's key. */
  private fun check(file: File): String? {
    val pm = app.packageManager
    val apk = pm.getPackageArchiveInfo(file.path, signingFlags())
      ?: return "The download is not an Android app."
    if (apk.packageName != app.packageName) return "The download is a different app."
    val me = installed()
    if (versionCode(apk) < versionCode(me)) return "The download is older than this Pier."
    val mine = currentCerts(me)
    val theirs = allCerts(apk)
    if (mine.isEmpty() || theirs.isEmpty() || !theirs.containsAll(mine)) {
      return "The download is signed with a different key than this Pier. Install it by hand."
    }
    return null
  }

  private fun install() {
    val file = verified ?: return send(failed("install", "Download the update first."))
    if (!canInstall()) return openPermission()
    if (busy) return send(failed("busy", "An update is already being prepared."))
    busy = true
    cancelled = false
    send(JSONObject().put("t", "installing"))
    work.execute {
      try {
        val installer = app.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        params.setAppPackageName(app.packageName)
        params.setSize(file.length())
        if (Build.VERSION.SDK_INT >= 26) params.setInstallReason(PackageManager.INSTALL_REASON_USER)
        if (Build.VERSION.SDK_INT >= 31) {
          params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
        }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
          session.openWrite("base.apk", 0, file.length()).use { out ->
            FileInputStream(file).use { input -> paced(input, out) { _, _ -> } }
            session.fsync(out)
          }
          var flags = PendingIntent.FLAG_UPDATE_CURRENT
          if (Build.VERSION.SDK_INT >= 31) flags = flags or PendingIntent.FLAG_MUTABLE
          val done = PendingIntent.getBroadcast(app, id, Intent(action).setPackage(app.packageName), flags)
          session.commit(done.intentSender)
        }
      } catch (e: Exception) {
        send(failed("install", e.message ?: "$e"))
      } finally {
        busy = false
      }
    }
  }

  // Small pieces, never faster than RATE, so the stick's slow storage stays free
  // for whatever else is reading from it.
  private fun paced(input: InputStream, out: OutputStream, each: (ByteArray, Int) -> Unit) {
    val buf = ByteArray(CHUNK)
    val start = SystemClock.elapsedRealtime()
    var moved = 0L
    while (!cancelled) {
      val n = input.read(buf)
      if (n < 0) break
      out.write(buf, 0, n)
      each(buf, n)
      moved += n
      val ahead = moved * 1000 / RATE - (SystemClock.elapsedRealtime() - start)
      if (ahead > 0) Thread.sleep(ahead)
    }
  }

  private fun send(m: JSONObject) {
    main.post {
      val to = page ?: return@post
      runCatching { to.postMessage(m.toString()) }
    }
  }

  private fun failed(reason: String, message: String) =
    JSONObject().put("t", "failed").put("reason", reason).put("message", message)

  fun stop() {
    cancelled = true
    runCatching { app.unregisterReceiver(result) }
    work.shutdown()
  }

  companion object {
    private const val ASSET_32 = "Pier-GoogleTV.apk"
    private const val ASSET_64 = "Pier-GoogleTV-64bit.apk"
    // Releases up to 1.3.2 have only the last two; the page picks a Pier file when there is one.
    private val ASSETS = setOf(ASSET_32, ASSET_64, "HarborGoogleTV.apk", "HarborGoogleTV-64bit.apk")
    private val TAG = Regex("^v\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}(-beta\\.\\d{1,4})?$")
    private const val RATE = 4L * 1024 * 1024
    private const val CHUNK = 64 * 1024
    private const val SPARE = 64L * 1024 * 1024

    @Suppress("DEPRECATION")
    private fun signingFlags(): Int =
      if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES

    @Suppress("DEPRECATION")
    private fun versionCode(p: PackageInfo): Long =
      if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else p.versionCode.toLong()

    private fun sha(bytes: ByteArray): String =
      MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

    /** The key or keys the installed app is signed with now. */
    @Suppress("DEPRECATION")
    private fun currentCerts(p: PackageInfo): Set<String> {
      if (Build.VERSION.SDK_INT >= 28) {
        val info = p.signingInfo ?: return emptySet()
        return info.apkContentsSigners?.map { sha(it.toByteArray()) }?.toSet() ?: emptySet()
      }
      return p.signatures?.map { sha(it.toByteArray()) }?.toSet() ?: emptySet()
    }

    /** Every key [p] vouches for, its rotation history included. */
    @Suppress("DEPRECATION")
    private fun allCerts(p: PackageInfo): Set<String> {
      if (Build.VERSION.SDK_INT >= 28) {
        val info = p.signingInfo ?: return emptySet()
        val history = if (info.hasMultipleSigners()) null else info.signingCertificateHistory
        val certs = info.apkContentsSigners.orEmpty().toList() + history.orEmpty().toList()
        return certs.map { sha(it.toByteArray()) }.toSet()
      }
      return p.signatures?.map { sha(it.toByteArray()) }?.toSet() ?: emptySet()
    }

    @Suppress("DEPRECATION")
    private fun confirmIntent(intent: Intent): Intent? =
      if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
      else intent.getParcelableExtra(Intent.EXTRA_INTENT)
  }
}
