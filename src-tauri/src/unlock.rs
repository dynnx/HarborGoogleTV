//! Touch ID for Harbor's own locks (macos/Unlock.swift). The PIN always works too.

#[cfg(target_os = "macos")]
mod mac {
    use std::collections::HashMap;
    use std::ffi::{c_char, CString};
    use std::sync::{Mutex, OnceLock};
    use tokio::sync::oneshot;

    extern "C" {
        fn harbor_unlock_available() -> bool;
        fn harbor_unlock_ask(reason: *const c_char, id: i64, answer: extern "C" fn(i64, bool));
    }

    fn waiting() -> &'static Mutex<HashMap<i64, oneshot::Sender<bool>>> {
        static WAITING: OnceLock<Mutex<HashMap<i64, oneshot::Sender<bool>>>> = OnceLock::new();
        WAITING.get_or_init(Default::default)
    }

    extern "C" fn answered(id: i64, ok: bool) {
        if let Some(sender) = waiting().lock().ok().and_then(|mut w| w.remove(&id)) {
            let _ = sender.send(ok);
        }
    }

    pub fn available() -> bool {
        // SAFETY: no arguments.
        unsafe { harbor_unlock_available() }
    }

    pub async fn ask(reason: String) -> bool {
        static NEXT: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(1);
        let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let (sender, receiver) = oneshot::channel();
        {
            let Ok(reason) = CString::new(reason) else {
                return false;
            };
            if let Ok(mut w) = waiting().lock() {
                w.insert(id, sender);
            }
            // SAFETY: the string is copied before the call returns.
            unsafe { harbor_unlock_ask(reason.as_ptr(), id, answered) };
        }
        receiver.await.unwrap_or(false)
    }
}

#[tauri::command]
pub fn unlock_available() -> bool {
    #[cfg(target_os = "macos")]
    return mac::available();
    #[cfg(not(target_os = "macos"))]
    false
}

/// `reason` completes "Harbor is trying to …".
#[tauri::command]
pub async fn unlock_ask(reason: String) -> bool {
    #[cfg(target_os = "macos")]
    return mac::ask(reason).await;
    #[cfg(not(target_os = "macos"))]
    {
        let _ = reason;
        false
    }
}
