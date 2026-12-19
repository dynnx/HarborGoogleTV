package app.harbor

import android.app.Activity
import android.content.Context
import android.net.nsd.NsdManager
import android.net.wifi.WifiManager
import android.os.Handler
import android.os.Looper
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * What the page can't do alone to play a film on another TV: look for Chromecasts, Rokus and DLNA
 * TVs on the Wi-Fi, and talk to them. Which TV, what it is told and what its answers mean is all in
 * src/lib/tv-cast.
 *
 * Only the app's own origin may talk to it, and it only reaches addresses in the home.
 */
class HarborCast(activity: Activity, web: WebView) {
  private val main = Handler(Looper.getMainLooper())
  private val app = activity.applicationContext
  private val nsd = app.getSystemService(Context.NSD_SERVICE) as? NsdManager
  private val wifi = app.getSystemService(Context.WIFI_SERVICE) as? WifiManager
  private var page: JavaScriptReplyProxy? = null
  private var looking: HarborSearch? = null
  private val lines = ConcurrentHashMap<Long, HarborCastChannel>()
  private val asking = pool("harbor-cast-ask", 6)
  // One at a time, so what is said to a TV arrives in the order it was said.
  private val saying = pool("harbor-cast-say", 1)

  init {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      WebViewCompat.addWebMessageListener(
        web,
        "HarborCast",
        setOf("http://tauri.localhost", "https://tauri.localhost"),
      ) { _, message, _, isMainFrame, reply ->
        val text = message.data
        if (isMainFrame && text != null) {
          page = reply
          runCatching { handle(JSONObject(text)) }
        }
      }
    }
  }

  private fun handle(m: JSONObject) {
    val id = m.optLong("id")
    when (m.getString("c")) {
      "find" -> find(id, m.getInt("ms").coerceIn(1000, 10_000))
      "http" -> asking.execute { send(http(m).put("t", "http").put("id", id)) }
      "probe" -> asking.execute { send(probe(m.getString("url")).put("t", "probed").put("id", id)) }
      "open" -> asking.execute { open(id, m.getString("host"), m.getInt("port")) }
      "send" -> saying.execute {
        runCatching { lines[id]?.send(m.getString("ns"), m.getString("to"), m.getString("payload")) }
      }
      "close" -> saying.execute { lines.remove(id)?.close() }
      // The page was loaded again and knows nothing of the lines it opened before.
      "reset" -> saying.execute { hangUp() }
    }
  }

  private fun find(id: Long, ms: Int) {
    looking?.stop()
    val search = nsd?.let {
      HarborSearch(it, main, "_googlecast._tcp", keepNetwork = true) { text, address, port ->
        JSONObject().put("id", text("id")).put("name", text("fn")).put("model", text("md"))
          .put("caps", text("ca")).put("host", address).put("port", port)
      }
    }
    looking = search
    search?.start()
    asking.execute {
      val lock = runCatching {
        wifi?.createMulticastLock("harbor-cast")?.apply {
          setReferenceCounted(false)
          acquire()
        }
      }.getOrNull()
      val replies = JSONArray()
      try {
        HarborCastSearch.search(ms).forEach {
          replies.put(JSONObject().put("from", it.from).put("text", it.text))
        }
      } catch (_: Exception) {
        // Without this the Chromecasts are still there.
      } finally {
        runCatching { lock?.release() }
      }
      val own = JSONArray(HarborCastSearch.own())
      main.post {
        search?.stop()
        if (looking === search) looking = null
        send(
          JSONObject().put("t", "found").put("id", id).put("own", own).put("replies", replies)
            .put("casts", JSONArray(search?.found?.values ?: emptyList<JSONObject>())),
        )
      }
    }
  }

  private fun http(m: JSONObject): JSONObject = runCatching {
    val headers = LinkedHashMap<String, String>()
    m.optJSONObject("headers")?.let { all -> all.keys().forEach { headers[it] = all.getString(it) } }
    val reply = HarborCastWire.ask(
      m.getString("method"), m.getString("url"), headers, m.optString("body"),
      m.getInt("ms").coerceIn(500, 20_000),
    )
    JSONObject().put("status", reply.status).put("body", reply.body)
  }.getOrElse { JSONObject().put("status", 0).put("body", HarborCastWire.why(it)) }

  private fun probe(url: String): JSONObject = runCatching {
    val reply = HarborCastWire.probe(url, 5000)
    JSONObject().put("status", reply.status).put("type", reply.type ?: "")
  }.getOrElse { JSONObject().put("status", 0).put("type", "") }

  private fun open(id: Long, host: String, port: Int) {
    val ears = object : HarborCastChannel.Ears {
      override fun heard(namespace: String, from: String, payload: String) = send(
        JSONObject().put("t", "heard").put("id", id).put("ns", namespace).put("from", from)
          .put("payload", payload),
      )
      override fun closed(why: String) {
        lines.remove(id)
        send(JSONObject().put("t", "closed").put("id", id).put("why", why))
      }
    }
    runCatching { HarborCastChannel.open(host, port, 8000, 5000, ears) }
      .onSuccess {
        lines[id] = it
        send(JSONObject().put("t", "opened").put("id", id))
      }
      .onFailure {
        send(JSONObject().put("t", "closed").put("id", id).put("why", HarborCastWire.why(it)))
      }
  }

  private fun hangUp() {
    lines.values.forEach { it.close() }
    lines.clear()
  }

  fun stop() {
    looking?.stop()
    looking = null
    saying.execute { hangUp() }
    saying.shutdown()
    asking.shutdown()
  }

  private fun send(m: JSONObject) {
    main.post {
      val to = page
      if (to != null && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
        runCatching { to.postMessage(m.toString()) }
      }
    }
  }

  private fun pool(name: String, size: Int): ExecutorService =
    Executors.newFixedThreadPool(size) { work -> Thread(work, name).apply { isDaemon = true } }
}
