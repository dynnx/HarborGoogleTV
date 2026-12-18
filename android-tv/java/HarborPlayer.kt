package app.harbor

import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.text.CueGroup
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.mediacodec.MediaCodecUtil
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MergingMediaSource
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONArray
import org.json.JSONObject

/**
 * Plays video with ExoPlayer on a surface behind Harbor's page, which turns
 * transparent while something plays. src/lib/player/exo-video.ts is the other
 * half: it makes this look like a <video> element to Harbor's player.
 *
 * Only the app's own origin may talk to it, so a trailer iframe cannot.
 */
@OptIn(UnstableApi::class)
class HarborPlayer(private val activity: MainActivity, private val web: WebView) {
  private val main = Handler(Looper.getMainLooper())
  private var exo: ExoPlayer? = null
  private var view: PlayerView? = null
  private var page: JavaScriptReplyProxy? = null
  private var readAhead: ReadAheadFactory? = null

  // Every load carries a number from the page; replies repeat it so a late
  // message about the previous video is ignored there.
  private var load = 0
  private var cueText = ""

  init {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      WebViewCompat.addWebMessageListener(
        web,
        "HarborExo",
        setOf("http://tauri.localhost", "https://tauri.localhost"),
      ) { _, message, _, isMainFrame, reply ->
        val text = message.data
        if (isMainFrame && text != null) {
          page = reply
          runCatching { handle(JSONObject(text)) }
            .onFailure { send(JSONObject().put("t", "error").put("code", 4).put("message", "$it")) }
        }
      }
    }
  }

  private fun handle(m: JSONObject) {
    when (m.getString("c")) {
      "load" -> start(m)
      "play" -> exo?.let { it.play(); state() }
      "pause" -> pause()
      "seek" -> exo?.let { it.seekTo(m.getLong("ms").coerceAtLeast(0)); state() }
      "volume" -> exo?.volume = m.getDouble("v").toFloat().coerceIn(0f, 1f)
      "rate" -> exo?.playbackParameters =
        PlaybackParameters(m.getDouble("r").toFloat().coerceIn(0.1f, 8f))
      "audio" -> select(C.TRACK_TYPE_AUDIO, m.getString("id"))
      "text" -> select(C.TRACK_TYPE_TEXT, if (m.isNull("id")) null else m.getString("id"))
      "fit" -> view?.resizeMode = when (m.getString("mode")) {
        "cover" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
        "fill" -> AspectRatioFrameLayout.RESIZE_MODE_FILL
        else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
      }
      "stop" -> release()
      "can" -> send(JSONObject().put("t", "can").put("uhd", plays4k()))
    }
  }

  private fun start(m: JSONObject) {
    release()
    load = m.getInt("load")

    val headers = HashMap<String, String>()
    m.optJSONObject("headers")?.let { h -> h.keys().forEach { headers[it] = h.getString(it) } }
    val http = DefaultHttpDataSource.Factory()
      .setAllowCrossProtocolRedirects(true)
      .setConnectTimeoutMs(20_000)
      .setReadTimeoutMs(30_000)
      .setDefaultRequestProperties(headers)
    headers.entries.firstOrNull { it.key.equals("user-agent", true) }?.let { http.setUserAgent(it.value) }

    val url = m.getString("url")
    val network = DefaultDataSource.Factory(activity, http)
    readAhead = if (m.optBoolean("ahead")) ReadAheadFactory(url, headers, activity, network) else null

    val renderers = DefaultRenderersFactory(activity)
      .setEnableDecoderFallback(true)
      .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)

    // A stick gives an app little memory. ExoPlayer's own limit for one video is
    // over 130 MB, so a heavy movie could get the whole app closed.
    val memory = DefaultLoadControl.Builder()
      .setTargetBufferBytes(48 * 1024 * 1024)
      .setPrioritizeTimeOverSizeThresholds(false)
      .build()

    val sources = DefaultMediaSourceFactory(readAhead ?: network)
    val player = ExoPlayer.Builder(activity, renderers)
      .setLoadControl(memory)
      .setMediaSourceFactory(sources)
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(C.USAGE_MEDIA)
          .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
          .build(),
        true,
      )
      .setHandleAudioBecomingNoisy(true)
      .build()
    // Harbor picks the subtitle; nothing inside the file may turn itself on.
    player.trackSelectionParameters = player.trackSelectionParameters.buildUpon()
      .setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
      .build()
    player.addListener(events)

    val surface = PlayerView(activity).apply {
      useController = false
      setShutterBackgroundColor(Color.BLACK)
      isFocusable = false
      descendantFocusability = ViewGroup.FOCUS_BLOCK_DESCENDANTS
      importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
      this.player = player
      // Text cues are drawn by Harbor in the viewer's own style. This view only
      // gets picture subtitles (Blu-ray, DVD), which have no text to send.
      subtitleView?.visibility = View.GONE
    }
    val root = activity.findViewById<ViewGroup>(android.R.id.content)
    root.addView(surface, 0, FrameLayout.LayoutParams(-1, -1))
    web.setBackgroundColor(Color.TRANSPARENT)

    exo = player
    view = surface
    val item = MediaItem.Builder().setUri(Uri.parse(url))
    m.optString("mime").takeIf { it.isNotEmpty() }?.let { item.setMimeType(it) }
    val from = m.optLong("ms", 0)
    // Some sites keep picture and sound in two files. They are played as one.
    val sound = m.optString("sound")
    if (sound.isNotEmpty()) {
      val both = MergingMediaSource(
        true,
        sources.createMediaSource(item.build()),
        sources.createMediaSource(MediaItem.fromUri(sound)),
      )
      player.setMediaSource(both, from)
    } else if (from > 0) player.setMediaItem(item.build(), from) else player.setMediaItem(item.build())
    player.playWhenReady = m.optBoolean("play", false)
    player.prepare()
    main.post(tick)
  }

  // A Full HD stick has no chip for 4K video and cannot do it in software either.
  private fun plays4k(): Boolean = runCatching {
    listOf(MimeTypes.VIDEO_H265, MimeTypes.VIDEO_H264, MimeTypes.VIDEO_AV1).any { type ->
      MediaCodecUtil.getDecoderInfos(type, false, false)
        .any { it.hardwareAccelerated && it.isVideoSizeAndRateSupportedV21(3840, 2160, 24.0) }
    }
  }.getOrDefault(true)

  fun pause() {
    exo?.let { it.pause(); state() }
  }

  fun release() {
    main.removeCallbacks(tick)
    cueText = ""
    view?.let { v ->
      v.player = null
      (v.parent as? ViewGroup)?.removeView(v)
      web.setBackgroundColor(Color.BLACK)
    }
    view = null
    exo?.let { it.removeListener(events); it.release() }
    exo = null
    readAhead?.close()
    readAhead = null
    activity.keepScreenOn(false)
  }

  // The page works through every report, so a paused video, which has nothing
  // new to say, reports once a second. Any change is sent at once by `events`.
  private var quiet = 0
  private val tick = object : Runnable {
    override fun run() {
      val p = exo ?: return
      val resting = !p.playWhenReady && p.playbackState == Player.STATE_READY
      quiet = if (resting) (quiet + 1) % 4 else 0
      if (quiet == 0) state()
      main.postDelayed(this, 250)
    }
  }

  private val events = object : Player.Listener {
    override fun onEvents(player: Player, events: Player.Events) {
      activity.keepScreenOn(player.playWhenReady && player.playbackState != Player.STATE_ENDED)
      state()
    }

    // `adb logcat -s HarborPlayer` then shows whether and where a movie stopped.
    override fun onPlaybackStateChanged(playbackState: Int) {
      val p = exo ?: return
      val name = when (playbackState) {
        Player.STATE_BUFFERING -> "waiting for data"
        Player.STATE_READY -> "ready"
        Player.STATE_ENDED -> "ended"
        else -> return
      }
      Log.i("HarborPlayer", "$name at ${p.currentPosition / 1000} s, ${p.totalBufferedDuration / 1000} s ahead")
    }

    override fun onTracksChanged(tracks: Tracks) {
      send(
        JSONObject().put("t", "tracks")
          .put("audio", list(tracks, C.TRACK_TYPE_AUDIO))
          .put("text", list(tracks, C.TRACK_TYPE_TEXT)),
      )
    }

    override fun onCues(group: CueGroup) {
      val text = group.cues.mapNotNull { it.text?.toString() }.filter { it.isNotBlank() }.joinToString("\n")
      val picture = group.cues.any { it.bitmap != null }
      view?.subtitleView?.visibility = if (picture) View.VISIBLE else View.GONE
      if (text != cueText) {
        cueText = text
        send(JSONObject().put("t", "cue").put("text", text).put("at", group.presentationTimeUs / 1e6))
      }
    }

    override fun onPlayerError(error: PlaybackException) {
      // Numbered like MediaError: 2 network, 3 decode, 4 not supported.
      val code = when (error.errorCode) {
        in 2000..2999 -> 2
        in 3000..3999 -> 4
        in 4000..4999 -> 3
        else -> 4
      }
      send(
        JSONObject().put("t", "error").put("code", code)
          .put("message", "${error.errorCodeName}: ${error.cause?.message ?: error.message}"),
      )
    }
  }

  private fun state() {
    val p = exo ?: return
    val size = p.videoSize
    send(
      JSONObject().put("t", "state")
        .put("pos", p.currentPosition / 1000.0)
        .put("dur", if (p.duration == C.TIME_UNSET) JSONObject.NULL else p.duration / 1000.0)
        .put("buf", p.bufferedPosition / 1000.0)
        .put("live", p.isCurrentMediaItemLive)
        .put("play", p.playWhenReady)
        .put("state", p.playbackState)
        .put("w", (size.width * size.pixelWidthHeightRatio).toInt())
        .put("h", size.height),
    )
  }

  private fun list(tracks: Tracks, type: Int): JSONArray {
    val out = JSONArray()
    tracks.groups.forEachIndexed { g, group ->
      if (group.type != type) return@forEachIndexed
      for (i in 0 until group.length) {
        val f = group.getTrackFormat(i)
        out.put(
          JSONObject().put("id", "$g:$i")
            .put("label", f.label ?: JSONObject.NULL)
            .put("lang", f.language ?: JSONObject.NULL)
            .put("codec", codec(f))
            .put("channels", f.channelCount.coerceAtLeast(0))
            .put("forced", f.selectionFlags and C.SELECTION_FLAG_FORCED != 0)
            .put("default", f.selectionFlags and C.SELECTION_FLAG_DEFAULT != 0)
            .put("on", group.isTrackSelected(i))
            .put("plays", group.isTrackSupported(i)),
        )
      }
    }
    return out
  }

  // Subtitles are converted before they reach the player, which keeps the
  // original type in `codecs`.
  private fun codec(f: Format): String =
    (if (f.sampleMimeType == MimeTypes.APPLICATION_MEDIA3_CUES) f.codecs else f.sampleMimeType)
      ?.substringAfter('/') ?: ""

  private fun select(type: Int, id: String?) {
    val p = exo ?: return
    val change = p.trackSelectionParameters.buildUpon().clearOverridesOfType(type)
    if (id == null) {
      change.setTrackTypeDisabled(type, true)
    } else {
      val (g, i) = id.split(":").map { it.toInt() }
      val group = p.currentTracks.groups.getOrNull(g) ?: return
      change.setTrackTypeDisabled(type, false)
        .setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, i))
    }
    p.trackSelectionParameters = change.build()
  }

  private fun send(m: JSONObject) {
    val to = page ?: return
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return
    runCatching { to.postMessage(m.put("load", load).toString()) }
  }
}
