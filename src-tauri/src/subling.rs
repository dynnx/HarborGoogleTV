//! Native half of Subling inside Harbor (`src/lib/subling`): its saved data, its requests to
//! dictionaries and translators, Apple's language recognizer, and the pictures and sound for cards.

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::Manager;

const STORAGE_FILE: &str = "subling-storage.json";
const MAX_RESPONSE_BYTES: usize = 64 * 1024 * 1024;
#[cfg(desktop)]
const FRAME_TIMEOUT: Duration = Duration::from_secs(25);
#[cfg(desktop)]
const AUDIO_TIMEOUT: Duration = Duration::from_secs(40);

// ---------------------------------------------------------------- storage

fn storage_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(STORAGE_FILE))
}

/// The Subling app for the Mac keeps the same file. Harbor starts from a copy of it, so the words,
/// cards and sync sign-in are there at once; after that each keeps its own and GitHub sync joins them.
#[cfg(target_os = "macos")]
fn subling_app_storage() -> Option<PathBuf> {
    let home = std::env::var_os("HOME")?;
    Some(
        Path::new(&home)
            .join("Library/Application Support/Subling")
            .join(STORAGE_FILE),
    )
}

#[cfg(not(target_os = "macos"))]
fn subling_app_storage() -> Option<PathBuf> {
    None
}

type Stored = HashMap<String, HashMap<String, String>>;

/// The saved areas, or None when there is nothing yet. A file that cannot be decoded is kept aside
/// rather than written over.
fn read_storage(path: &Path, seed: Option<&Path>) -> Result<Option<String>, String> {
    if path.exists() {
        let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
        if serde_json::from_str::<Stored>(&text).is_ok() {
            return Ok(Some(text));
        }
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_secs());
        let aside = path.with_file_name(format!("subling-storage.unreadable-{stamp}.json"));
        std::fs::rename(path, aside).map_err(|e| e.to_string())?;
        return Ok(None);
    }
    let Some(text) = seed.and_then(|p| std::fs::read_to_string(p).ok()) else {
        return Ok(None);
    };
    Ok(serde_json::from_str::<Stored>(&text).is_ok().then_some(text))
}

#[tauri::command]
pub fn subling_storage_load(app: tauri::AppHandle) -> Result<Option<String>, String> {
    read_storage(&storage_path(&app)?, subling_app_storage().as_deref())
}

#[tauri::command]
pub fn subling_storage_save(app: tauri::AppHandle, content: String) -> Result<(), String> {
    serde_json::from_str::<Stored>(&content).map_err(|e| format!("not Subling data: {e}"))?;
    crate::settings_store::write_atomic(&storage_path(&app)?, &content)
}

// ---------------------------------------------------------------- fetch

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SublingFetchArgs {
    id: String,
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    /// Base64.
    body: Option<String>,
    redirect: Option<String>,
    user_agent: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SublingFetchReply {
    status: u16,
    status_text: String,
    headers: Vec<(String, String)>,
    url: String,
    redirected: bool,
    body: String,
}

/// No cookies and no cache, like an extension's `credentials: 'omit'`.
fn client(follow: bool) -> Result<reqwest::Client, String> {
    static CLIENTS: OnceLock<Mutex<HashMap<bool, reqwest::Client>>> = OnceLock::new();
    let mut clients = CLIENTS
        .get_or_init(Default::default)
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if let Some(c) = clients.get(&follow) {
        return Ok(c.clone());
    }
    let policy = if follow {
        reqwest::redirect::Policy::limited(10)
    } else {
        reqwest::redirect::Policy::none()
    };
    let c = reqwest::Client::builder()
        .redirect(policy)
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;
    clients.insert(follow, c.clone());
    Ok(c)
}

type Running = Mutex<HashMap<String, tokio::sync::oneshot::Sender<()>>>;
fn running() -> &'static Running {
    static RUNNING: OnceLock<Running> = OnceLock::new();
    RUNNING.get_or_init(Default::default)
}

async fn run_fetch(args: SublingFetchArgs) -> Result<SublingFetchReply, String> {
    let url = reqwest::Url::parse(&args.url).map_err(|_| "Bad URL".to_string())?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("Bad URL".into());
    }
    let mode = args.redirect.as_deref().unwrap_or("follow");
    let method = args.method.as_deref().unwrap_or("GET").to_uppercase();
    let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    let mut req = client(mode == "follow")?.request(method, url.clone());
    let headers = args.headers.unwrap_or_default();
    if !headers.keys().any(|k| k.eq_ignore_ascii_case("user-agent")) {
        if let Some(ua) = args.user_agent.filter(|u| !u.is_empty()) {
            req = req.header("User-Agent", ua);
        }
    }
    for (k, v) in headers {
        req = req.header(k, v);
    }
    if let Some(body) = args.body {
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(body)
            .map_err(|e| e.to_string())?;
        req = req.body(bytes);
    }
    let mut res = req.send().await.map_err(|e| e.without_url().to_string())?;
    if mode == "error" && res.status().is_redirection() {
        return Err("Redirected".into());
    }
    let status = res.status();
    let headers = res
        .headers()
        .iter()
        .filter(|(k, _)| !matches!(k.as_str(), "content-encoding" | "content-length"))
        .filter_map(|(k, v)| Some((k.to_string(), v.to_str().ok()?.to_string())))
        .collect();
    let last = res.url().to_string();
    let mut bytes = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.without_url().to_string())? {
        if bytes.len() + chunk.len() > MAX_RESPONSE_BYTES {
            return Err("The answer is too large".into());
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(SublingFetchReply {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or_default().to_string(),
        redirected: last != url.as_str() && !status.is_redirection(),
        url: last,
        headers,
        body: base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

#[tauri::command]
pub async fn subling_fetch(args: SublingFetchArgs) -> Result<SublingFetchReply, String> {
    let (stop, stopped) = tokio::sync::oneshot::channel();
    let id = args.id.clone();
    if let Ok(mut r) = running().lock() {
        r.insert(id.clone(), stop);
    }
    let out = tokio::select! {
        out = run_fetch(args) => out,
        _ = stopped => Err("Aborted".into()),
    };
    if let Ok(mut r) = running().lock() {
        r.remove(&id);
    }
    out
}

#[tauri::command]
pub fn subling_fetch_abort(id: String) {
    if let Ok(mut r) = running().lock() {
        if let Some(stop) = r.remove(&id) {
            let _ = stop.send(());
        }
    }
}

// ---------------------------------------------------------------- language

#[derive(Serialize)]
pub struct GuessedLanguage {
    language: String,
    percentage: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageGuess {
    is_reliable: bool,
    languages: Vec<GuessedLanguage>,
}

/// chrome.i18n.detectLanguage, answered by Apple's recognizer.
#[cfg(target_os = "macos")]
fn hypotheses(text: &str) -> Vec<(String, f64)> {
    use objc2::rc::{autoreleasepool, Retained};
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::{NSDictionary, NSNumber, NSString};

    #[link(name = "NaturalLanguage", kind = "framework")]
    extern "C" {}

    autoreleasepool(|_| {
        let text = NSString::from_str(text);
        // SAFETY: NLLanguageRecognizer is linked above; the selectors and types are its documented ones.
        let found: Retained<NSDictionary<NSString, NSNumber>> = unsafe {
            let recognizer: Retained<AnyObject> = msg_send![class!(NLLanguageRecognizer), new];
            let _: () = msg_send![&*recognizer, processString: &*text];
            msg_send![&*recognizer, languageHypothesesWithMaximum: 3usize]
        };
        let (keys, values) = found.to_vecs();
        keys.iter()
            .zip(values.iter())
            .map(|(k, v)| (k.to_string(), v.as_f64()))
            .collect()
    })
}

#[cfg(not(target_os = "macos"))]
fn hypotheses(_text: &str) -> Vec<(String, f64)> {
    Vec::new()
}

#[tauri::command]
pub async fn subling_detect_language(text: String) -> LanguageGuess {
    let length = text.chars().count();
    let mut found = tauri::async_runtime::spawn_blocking(move || hypotheses(&text))
        .await
        .unwrap_or_default();
    found.sort_by(|a, b| b.1.total_cmp(&a.1));
    LanguageGuess {
        is_reliable: length >= 8 && found.first().is_some_and(|(_, p)| *p >= 0.6),
        languages: found
            .into_iter()
            .map(|(language, p)| GuessedLanguage {
                language: match language.as_str() {
                    "zh-Hans" => "zh-CN".into(),
                    "zh-Hant" => "zh-TW".into(),
                    _ => language,
                },
                percentage: (p * 100.0).round() as u32,
            })
            .collect(),
    }
}

// ---------------------------------------------------------------- pictures and sound for cards

#[cfg(desktop)]
pub(crate) fn input_args(
    source: &str,
    headers: &Option<HashMap<String, String>>,
) -> Result<Vec<String>, String> {
    let remote = source.starts_with("http://") || source.starts_with("https://");
    let path = source.strip_prefix("file://").unwrap_or(source);
    // ffmpeg has protocols that read other files ("concat:", "subfile:"): only addresses and real files.
    if !remote && !Path::new(path).is_file() {
        return Err("Nothing is playing.".into());
    }
    let mut args = Vec::new();
    if remote {
        let (ua, _) = crate::mpv::stream_http_options(headers);
        args.extend(["-user_agent".to_string(), ua]);
        if let Some(h) = headers {
            let fields = crate::subsync::url_guard::safe_header_blob(h);
            if !fields.is_empty() {
                args.extend(["-headers".to_string(), fields]);
            }
        }
        args.extend(["-rw_timeout".to_string(), "15000000".to_string()]);
    }
    args.extend(["-i".to_string(), path.to_string()]);
    Ok(args)
}

#[cfg(desktop)]
async fn cut(
    start: f64,
    input: Vec<String>,
    output: Vec<String>,
    timeout: Duration,
) -> Result<Vec<u8>, String> {
    let ffmpeg = crate::transcode::locate_ffmpeg().ok_or("ffmpeg not found")?;
    let mut cmd = std::process::Command::new(ffmpeg);
    cmd.args(["-hide_banner", "-loglevel", "error", "-nostdin", "-ss"])
        .arg(format!("{:.3}", start.max(0.0)))
        .args(input)
        .args(output);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = crate::process_output::output(cmd, timeout)
        .await
        .map_err(|e| format!("ffmpeg: {e}"))?;
    if !out.status.success() && out.stdout.len() < 1000 {
        let text = String::from_utf8_lossy(&out.stderr);
        return Err(text.lines().last().unwrap_or("ffmpeg failed").chars().take(200).collect());
    }
    Ok(out.stdout)
}

/// A JPEG of the picture at `time`, at most `max_w` wide, as base64.
#[cfg(desktop)]
#[tauri::command]
pub async fn subling_frame(
    source: String,
    headers: Option<HashMap<String, String>>,
    time: f64,
    max_w: u32,
) -> Result<String, String> {
    let w = max_w.clamp(160, 1920);
    let filter = format!("scale='min({w},iw)':-2");
    let output = [
        "-frames:v", "1", "-an", "-sn", "-vf", filter.as_str(), "-q:v", "3", "-f", "image2",
        "-c:v", "mjpeg", "pipe:1",
    ];
    let bytes = cut(
        time,
        input_args(&source, &headers)?,
        output.map(String::from).to_vec(),
        FRAME_TIMEOUT,
    )
    .await?;
    if bytes.len() < 500 {
        return Err("No picture at that moment.".into());
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

/// The sound from `start` to `end` as Ogg Opus, base64. `audio_index` counts the audio tracks.
#[cfg(desktop)]
#[tauri::command]
pub async fn subling_audio(
    source: String,
    headers: Option<HashMap<String, String>>,
    start: f64,
    end: f64,
    audio_index: Option<u32>,
) -> Result<String, String> {
    let length = format!("{:.3}", (end - start).clamp(0.3, 60.0));
    let map = format!("0:a:{}?", audio_index.unwrap_or(0));
    let output = [
        "-map", map.as_str(), "-t", length.as_str(), "-vn", "-sn", "-ac", "2", "-ar", "48000",
        "-c:a", "libopus", "-b:a", "64k", "-f", "ogg", "pipe:1",
    ];
    let bytes = cut(
        start,
        input_args(&source, &headers)?,
        output.map(String::from).to_vec(),
        AUDIO_TIMEOUT,
    )
    .await?;
    if bytes.len() < 1000 {
        return Err("No sound at that moment.".into());
    }
    Ok(base64::engine::general_purpose::STANDARD.encode(bytes))
}

#[cfg(desktop)]
#[derive(Serialize)]
pub struct EmbeddedLine {
    start: f64,
    end: f64,
    text: String,
}

/// Lines `from..from + length` seconds of a subtitle inside a remote MKV, read through the file's
/// own index, so the video itself is not downloaded. Empty when the file has no usable index.
#[cfg(desktop)]
#[tauri::command]
pub async fn subling_embedded_lines(
    source: String,
    headers: Option<HashMap<String, String>>,
    stream_index: u32,
    from: f64,
    length: f64,
) -> Result<Vec<EmbeddedLine>, String> {
    let window = [(from.max(0.0), length.clamp(1.0, 1800.0))];
    let lines = crate::indexed_mkv_subtitles::extract(
        &source,
        stream_index,
        headers.as_ref(),
        Some(&window),
    )
    .await
    .unwrap_or_default();
    Ok(lines
        .into_iter()
        .map(|line| EmbeddedLine {
            start: line.start_ms as f64 / 1000.0,
            end: line.end_ms as f64 / 1000.0,
            text: line.text,
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("subling-test-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn storage_starts_from_the_subling_app_once() {
        let dir = scratch("seed");
        let (own, seed) = (dir.join("own.json"), dir.join("seed.json"));
        std::fs::write(&seed, r#"{"local":{"w:fr":"{}"},"sync":{}}"#).unwrap();
        assert!(read_storage(&own, Some(&seed)).unwrap().unwrap().contains("w:fr"));
        std::fs::write(&own, r#"{"local":{"w:es":"{}"}}"#).unwrap();
        assert!(read_storage(&own, Some(&seed)).unwrap().unwrap().contains("w:es"));
    }

    #[test]
    fn unreadable_storage_is_kept_aside() {
        let dir = scratch("broken");
        let own = dir.join("subling-storage.json");
        std::fs::write(&own, "{oops").unwrap();
        assert!(read_storage(&own, None).unwrap().is_none());
        let kept = std::fs::read_dir(&dir).unwrap().flatten().next().unwrap();
        assert!(kept.file_name().to_string_lossy().contains("unreadable"));
        assert_eq!(std::fs::read_to_string(kept.path()).unwrap(), "{oops");
    }

    #[test]
    fn only_addresses_and_files_reach_ffmpeg() {
        assert!(input_args("concat:/etc/passwd", &None).is_err());
        assert!(input_args("-f", &None).is_err());
        let args = input_args("https://example.com/a.mkv", &None).unwrap();
        assert_eq!(args.last().unwrap(), "https://example.com/a.mkv");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn recognizes_a_language() {
        let mut found = hypotheses("Bonjour, je voudrais un café et un croissant, s'il vous plaît.");
        found.sort_by(|a, b| b.1.total_cmp(&a.1));
        assert_eq!(found[0].0, "fr");
        assert!(found[0].1 > 0.6);
    }
}
