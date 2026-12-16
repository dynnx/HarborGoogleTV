//! The screen at the video's own frame rate while it plays in full screen (macos/Display.swift).

#[cfg(target_os = "macos")]
extern "C" {
    fn harbor_display_match(x: f64, y: f64, fps: f64) -> f64;
    fn harbor_display_restore();
    #[cfg(test)]
    fn harbor_display_best(rates: *const f64, count: isize, now: f64, fps: f64) -> f64;
}

/// The new refresh rate, or 0 when the screen's own was right or it has no better one.
#[tauri::command]
pub fn display_match_rate(window: tauri::WebviewWindow, fps: f64) -> Result<f64, String> {
    #[cfg(target_os = "macos")]
    {
        let scale = window.scale_factor().map_err(|e| e.to_string())?;
        let place = window.outer_position().map_err(|e| e.to_string())?;
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let x = (f64::from(place.x) + f64::from(size.width) / 2.0) / scale;
        let y = (f64::from(place.y) + f64::from(size.height) / 2.0) / scale;
        // SAFETY: plain numbers in and out.
        Ok(unsafe { harbor_display_match(x, y, fps) })
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (window, fps);
        Ok(0.0)
    }
}

#[tauri::command]
pub fn display_restore_rate() {
    #[cfg(target_os = "macos")]
    // SAFETY: no arguments; does nothing when nothing was changed.
    unsafe {
        harbor_display_restore()
    };
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    fn best(rates: &[f64], now: f64, fps: f64) -> f64 {
        // SAFETY: the pointer and length are of the same slice.
        unsafe { super::harbor_display_best(rates.as_ptr(), rates.len() as isize, now, fps) }
    }

    #[test]
    fn picks_a_rate_that_shows_every_picture_equally_long() {
        let rates = [47.95, 48.0, 50.0, 59.94, 60.0];
        assert_eq!(best(&rates, 60.0, 23.976), 47.95);
        assert_eq!(best(&rates, 60.0, 24.0), 48.0);
        assert_eq!(best(&rates, 60.0, 25.0), 50.0);
        assert_eq!(best(&rates, 60.0, 30.0), 0.0);
        assert_eq!(best(&rates, 60.0, 59.94), 0.0);
        assert_eq!(best(&[60.0, 120.0], 120.0, 24.0), 0.0);
        assert_eq!(best(&[60.0], 60.0, 24.0), 0.0);
    }
}
