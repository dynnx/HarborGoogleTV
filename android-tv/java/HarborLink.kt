package app.harbor

import android.app.Activity
import android.content.Context
import android.media.AudioManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.InputDevice
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * Lets Harbor on an iPhone find this television and talk to its page: announces
 * the service on the Wi-Fi and passes requests between [HarborLinkServer] and
 * src/lib/tv-link, which decides what they may do. Off until the page starts it,
 * and while Harbor is not on screen.
 *
 * Also the way out: looks for other Harbors and passes the page's requests to one
 * ([HarborLinkClient]), so a film can go on there.
 *
 * Only the app's own origin may talk to it, so a trailer iframe cannot.
 */
class HarborLink(private val activity: Activity, web: WebView) {
  // The name given to this television in its own settings.
  private val name = Settings.Global.getString(activity.contentResolver, "device_name")?.trim()
    ?.takeIf { it.isNotEmpty() } ?: Build.MODEL
  private val main = Handler(Looper.getMainLooper())
  private val nsd = activity.applicationContext.getSystemService(Context.NSD_SERVICE) as? NsdManager
  private val audio = activity.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private var page: JavaScriptReplyProxy? = null
  private var server: HarborLinkServer? = null
  private var announced: NsdManager.RegistrationListener? = null
  private var wanted: JSONObject? = null
  private var port = 0
  private var visible = true
  private val asking: ExecutorService = Executors.newFixedThreadPool(2) { work ->
    Thread(work, "harbor-link-ask").apply { isDaemon = true }
  }
  private var looking: HarborSearch? = null

  init {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      WebViewCompat.addWebMessageListener(
        web,
        "HarborLink",
        setOf("http://tauri.localhost", "https://tauri.localhost"),
      ) { _, message, _, isMainFrame, reply ->
        val text = message.data
        if (isMainFrame && text != null) {
          page = reply
          runCatching { handle(JSONObject(text)) }.onFailure { send(failed("$it")) }
        }
      }
    }
  }

  private fun handle(m: JSONObject) {
    when (m.getString("c")) {
      "start" -> {
        wanted = m
        port = m.optInt("port", 0)
        stop()
        if (visible) start()
      }
      "stop" -> {
        wanted = null
        stop()
      }
      "key" -> press(m.getString("key"))
      "volume" -> audio?.adjustStreamVolume(
        AudioManager.STREAM_MUSIC,
        when (m.getInt("step")) {
          1 -> AudioManager.ADJUST_RAISE
          -1 -> AudioManager.ADJUST_LOWER
          else -> AudioManager.ADJUST_TOGGLE_MUTE
        },
        AudioManager.FLAG_SHOW_UI,
      )
      "find" -> find(m.getLong("id"), m.getLong("ms").coerceIn(500, 10_000))
      "ask" -> asking.execute { ask(m) }
      "reply" -> server?.answer(m.getLong("id"), m.getInt("status"), m.getString("body"))
    }
  }

  private fun find(id: Long, ms: Long) {
    looking?.stop()
    val search = nsd?.let {
      HarborSearch(it, main, "_harbor-link._tcp") { text, address, port ->
        JSONObject().put("id", text("id")).put("name", text("name")).put("kind", text("kind"))
          .put("host", address).put("port", port)
      }
    }
    looking = search
    search?.start()
    main.postDelayed({
      search?.stop()
      if (looking === search) looking = null
      send(
        JSONObject().put("t", "found").put("id", id).put("name", name)
          .put("harbors", JSONArray(search?.found?.values ?: emptyList<JSONObject>())),
      )
    }, ms)
  }

  private fun ask(m: JSONObject) {
    val reply = runCatching {
      HarborLinkClient.ask(
        m.getString("host"), m.getInt("port"), m.getString("method"), m.getString("path"),
        m.getString("token"), m.getString("body"), m.getInt("ms").coerceIn(1000, 60_000),
      )
    }.getOrElse { HarborLinkClient.Reply(0, "") }
    val json = JSONObject().put("t", "answered").put("id", m.optLong("id"))
      .put("status", reply.status).put("body", reply.body)
    main.post { send(json) }
  }

  // Takes the road a real remote's key takes, so the page can't tell them apart.
  private fun press(key: String) {
    val code = when (key) {
      "up" -> KeyEvent.KEYCODE_DPAD_UP
      "down" -> KeyEvent.KEYCODE_DPAD_DOWN
      "left" -> KeyEvent.KEYCODE_DPAD_LEFT
      "right" -> KeyEvent.KEYCODE_DPAD_RIGHT
      "select" -> KeyEvent.KEYCODE_DPAD_CENTER
      "back" -> KeyEvent.KEYCODE_BACK
      else -> return
    }
    if (!visible) return
    val down = SystemClock.uptimeMillis()
    for (action in intArrayOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
      activity.dispatchKeyEvent(
        KeyEvent(
          down, SystemClock.uptimeMillis(), action, code, 0, 0, KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0,
          InputDevice.SOURCE_KEYBOARD or InputDevice.SOURCE_DPAD,
        ),
      )
    }
  }

  fun show(on: Boolean) {
    visible = on
    if (!on) stop() else if (server == null && wanted != null) start()
  }

  private fun start() {
    val m = wanted ?: return
    val created = HarborLinkServer { request ->
      val json = JSONObject()
        .put("t", "request")
        .put("id", request.id)
        .put("method", request.method)
        .put("path", request.path)
        .put("query", request.query)
        .put("authorization", request.authorization)
        .put("body", request.body)
      main.post { send(json) }
    }
    try {
      port = created.start(port)
    } catch (e: Exception) {
      send(failed("$e"))
      return
    }
    server = created
    send(JSONObject().put("t", "ready").put("port", port).put("name", name))
    announce(m.getString("id"))
  }

  private fun announce(id: String) {
    val manager = nsd ?: return
    val info = NsdServiceInfo().apply {
      // Google's own remote service already announces the plain device name, and
      // Android refuses a second service with the same one. Phones show "name" below.
      serviceName = "Harbor ${this@HarborLink.name}".take(40)
      serviceType = "_harbor-link._tcp"
      port = this@HarborLink.port
      setAttribute("id", id)
      setAttribute("name", this@HarborLink.name)
      setAttribute("api", "1")
      setAttribute("kind", "googletv")
    }
    val listener = object : NsdManager.RegistrationListener {
      override fun onServiceRegistered(info: NsdServiceInfo) {}
      override fun onRegistrationFailed(info: NsdServiceInfo, code: Int) {
        main.post { send(failed("announce $code")) }
      }
      override fun onServiceUnregistered(info: NsdServiceInfo) {}
      override fun onUnregistrationFailed(info: NsdServiceInfo, code: Int) {}
    }
    runCatching { manager.registerService(info, NsdManager.PROTOCOL_DNS_SD, listener) }
      .onSuccess { announced = listener }
      .onFailure { send(failed("$it")) }
  }

  fun stop() {
    announced?.let { listener -> runCatching { nsd?.unregisterService(listener) } }
    announced = null
    server?.stop()
    server = null
  }

  private fun failed(reason: String) = JSONObject().put("t", "failed").put("message", reason)

  private fun send(m: JSONObject) {
    val to = page ?: return
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
    runCatching { to.postMessage(m.toString()) }
  }
}

/** Everything that announces itself on the Wi-Fi as [type] right now: other Harbors, Chromecasts. */
internal class HarborSearch(
  private val nsd: NsdManager,
  private val main: Handler,
  private val type: String,
  /** Keeps the network card's name, which an IPv6 address may need to be reached. */
  private val keepNetwork: Boolean = false,
  private val describe: (text: (String) -> String, host: String, port: Int) -> JSONObject,
) {
  val found = LinkedHashMap<String, JSONObject>()
  private val waiting = ArrayDeque<NsdServiceInfo>()
  private var resolving = false
  private var stopped = false

  private val listener = object : NsdManager.DiscoveryListener {
    override fun onServiceFound(info: NsdServiceInfo) {
      main.post {
        waiting.addLast(info)
        next()
      }
    }
    override fun onServiceLost(info: NsdServiceInfo) {
      main.post { found.remove(info.serviceName) }
    }
    override fun onDiscoveryStarted(type: String) {}
    override fun onDiscoveryStopped(type: String) {}
    override fun onStartDiscoveryFailed(type: String, code: Int) {}
    override fun onStopDiscoveryFailed(type: String, code: Int) {}
  }

  fun start() {
    runCatching { nsd.discoverServices(type, NsdManager.PROTOCOL_DNS_SD, listener) }
  }

  fun stop() {
    if (stopped) return
    stopped = true
    waiting.clear()
    runCatching { nsd.stopServiceDiscovery(listener) }
  }

  // Android looks up one address at a time and refuses a second question meanwhile.
  @Suppress("DEPRECATION")
  private fun next() {
    if (resolving || stopped) return
    val info = waiting.removeFirstOrNull() ?: return
    resolving = true
    val answer = object : NsdManager.ResolveListener {
      override fun onServiceResolved(resolved: NsdServiceInfo) = done(resolved)
      override fun onResolveFailed(info: NsdServiceInfo, code: Int) {
        // Another search of this app is asking; take its turn after that one.
        if (code == NsdManager.FAILURE_ALREADY_ACTIVE) {
          main.postDelayed({
            if (!stopped) waiting.addLast(info)
            done(null)
          }, 120)
        } else {
          done(null)
        }
      }
    }
    runCatching { nsd.resolveService(info, answer) }.onFailure { done(null) }
  }

  private fun done(info: NsdServiceInfo?) {
    main.post {
      resolving = false
      if (info != null) read(info)
      next()
    }
  }

  @Suppress("DEPRECATION")
  private fun read(info: NsdServiceInfo) {
    val host = info.host ?: return
    if (!HarborLinkServer.isLocal(host)) return
    val text = { key: String -> info.attributes[key]?.toString(Charsets.UTF_8) ?: "" }
    val written = host.hostAddress ?: ""
    // An address may carry the network card's name after a "%".
    val address = if (keepNetwork) written else written.substringBefore('%')
    found[info.serviceName] = describe(text, address, info.port)
  }
}
