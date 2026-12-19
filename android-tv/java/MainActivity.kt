package app.harbor

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import android.view.InputDevice
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.WebView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

// Copied over the activity Tauri generates (android-tv/apply.mjs).
class MainActivity : TauriActivity() {
  private var web: WebView? = null
  private var player: HarborPlayer? = null
  private var link: HarborLink? = null
  private var cast: HarborCast? = null
  private var update: HarborUpdate? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    super.onCreate(savedInstanceState)
    window.setBackgroundDrawableResource(android.R.color.black)
    WindowInsetsControllerCompat(window, window.decorView).apply {
      systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      hide(WindowInsetsCompat.Type.systemBars())
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onWebViewCreate(webView: WebView) {
    // Off unless asked for over adb: setprop log.tag.HarborInspect DEBUG
    if (Log.isLoggable("HarborInspect", Log.DEBUG)) WebView.setWebContentsDebuggingEnabled(true)
    web = webView
    // This app only runs on televisions, but a stick's WebView names the
    // hardware ("Chromecast"), which Harbor does not recognise as a TV.
    val agent = webView.settings.userAgentString
    if (!agent.contains("Android TV")) webView.settings.userAgentString = "$agent Android TV"
    // Without these the WebView ignores the width index-tv.html asks for, lays the
    // page out at 960 and everything comes out a third too big.
    webView.settings.useWideViewPort = true
    webView.settings.loadWithOverviewMode = true
    webView.settings.mediaPlaybackRequiresUserGesture = false
    webView.setBackgroundColor(Color.BLACK)
    player = HarborPlayer(this, webView)
    link = HarborLink(this, webView)
    cast = HarborCast(this, webView)
    update = HarborUpdate(this, webView)
  }

  // Back reaches the page as Escape, which is what Harbor's TV screens listen
  // for. Leaving the app is Home, as on every other TV app with its own menus.
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    val view = web
    // The page opens without Android's focus: the first arrow only went into giving
    // it that, and OK and Back did nothing at all until one was pressed.
    if (view != null && !view.hasFocus()) view.requestFocus()
    if (event.keyCode == KeyEvent.KEYCODE_BACK && view != null) {
      return view.dispatchKeyEvent(KeyEvent(event.action, KeyEvent.KEYCODE_ESCAPE))
    }
    return super.dispatchKeyEvent(asRemoteKey(event))
  }

  // Some remotes (the onn. stick's) tell Android they are a joystick. The WebView
  // then keeps their arrows for the gamepad API and the page never sees a key, so
  // arrows from anything without a controller's A button are passed on as a keyboard's.
  private fun asRemoteKey(event: KeyEvent): KeyEvent {
    when (event.keyCode) {
      KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_DPAD_DOWN,
      KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_DPAD_RIGHT -> {}
      else -> return event
    }
    val device = event.device ?: return event
    val joystick = device.supportsSource(InputDevice.SOURCE_JOYSTICK)
    if (!joystick || device.hasKeys(KeyEvent.KEYCODE_BUTTON_A)[0]) return event
    return KeyEvent(
      event.downTime, event.eventTime, event.action, event.keyCode, event.repeatCount,
      event.metaState, KeyCharacterMap.VIRTUAL_KEYBOARD, event.scanCode, event.flags,
      InputDevice.SOURCE_KEYBOARD or InputDevice.SOURCE_DPAD,
    )
  }

  fun keepScreenOn(on: Boolean) {
    val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
    if (on) window.addFlags(flag) else window.clearFlags(flag)
  }

  override fun onStart() {
    super.onStart()
    link?.show(true)
  }

  override fun onStop() {
    player?.pause()
    link?.show(false)
    super.onStop()
  }

  override fun onDestroy() {
    player?.release()
    player = null
    link?.stop()
    link = null
    cast?.stop()
    cast = null
    update?.stop()
    update = null
    super.onDestroy()
  }
}
