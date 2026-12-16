//! Only in builds made with the `check` feature, never in the app itself: lets a script ask the
//! running page questions, and keeps the page drawing while other windows cover it.
//!
//! `HARBOR_CHECK_DIR/ask.js` is run as the body of an async function; what it returns is written
//! to `HARBOR_CHECK_DIR/answer.json`.

use std::time::Duration;
use tauri::{AppHandle, Listener, Manager};

const ANSWER_EVENT: &str = "harbor-check-answer";

pub fn install(app: &AppHandle) {
    let Some(dir) = std::env::var_os("HARBOR_CHECK_DIR").map(std::path::PathBuf::from) else {
        return;
    };
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    #[cfg(target_os = "macos")]
    let _ = window.with_webview(|webview| unsafe {
        let view = webview.inner() as *mut objc2::runtime::AnyObject;
        let _: () = objc2::msg_send![view, _setWindowOcclusionDetectionEnabled: false];
    });
    let answer = dir.join("answer.json");
    app.listen_any(ANSWER_EVENT, move |event| {
        let half = answer.with_extension("half");
        if std::fs::write(&half, event.payload()).is_ok() {
            let _ = std::fs::rename(&half, &answer);
        }
    });
    std::thread::spawn(move || {
        let ask = dir.join("ask.js");
        loop {
            std::thread::sleep(Duration::from_millis(150));
            let Ok(script) = std::fs::read_to_string(&ask) else {
                continue;
            };
            let _ = std::fs::remove_file(&ask);
            let _ = window.eval(format!(
                "(async()=>{{let payload;try{{payload={{ok:await(async()=>{{{script}\n}})()??null}}}}\
                 catch(error){{payload={{error:String(error&&error.stack||error)}}}}\
                 window.__TAURI_INTERNALS__.invoke('plugin:event|emit',{{event:'{ANSWER_EVENT}',payload}})}})()"
            ));
        }
    });
}
