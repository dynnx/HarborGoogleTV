//! Subtitles made from a video's sound (`src/lib/subling/made.ts`). ffmpeg reads only the sound of
//! what is playing, over a connection of its own and ahead of the picture, and Apple's speech
//! recognition on this Mac (macos/Ears.swift) turns it into words. Nothing goes out, nothing is kept.

use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use tauri::ipc::Channel;

const RATE: f64 = 16_000.0;
const BLOCK_BYTES: usize = 6_400; // 0.2 s

/// Which moment of the video each part of the sound read so far belongs to. ffmpeg gives the
/// stream's own times, which jump where an advert or a hole begins.
#[derive(Default)]
struct Clock {
    marks: Vec<(f64, f64)>,
    end: f64,
}

impl Clock {
    fn add(&mut self, seconds: f64, at: f64) {
        let here = self.marks.last().map(|(s, v)| v + self.end - s);
        if here.is_none_or(|here| (here - at).abs() > 0.25) {
            self.marks.push((self.end, at));
        }
        self.end += seconds;
    }

    fn video(&self, sound: f64) -> f64 {
        let mark = self.marks.iter().rev().find(|(s, _)| *s <= sound + 0.001);
        mark.or(self.marks.first()).map_or(sound, |(s, v)| v + sound - s)
    }
}

/// `pts_time` and `nb_samples` of one of ffmpeg's ashowinfo lines.
fn shown_frame(line: &str) -> Option<(f64, f64)> {
    let field = |name: &str| line.split(name).nth(1)?.split_whitespace().next()?.parse::<f64>().ok();
    Some((field(" pts_time:")?, field(" nb_samples:")?))
}

#[derive(Default)]
struct Reading {
    allowed: f64,
    given: f64,
    stopped: bool,
    child: Option<Child>,
}

struct Job {
    channel: Channel<Value>,
    clock: Mutex<Clock>,
    reading: Mutex<Reading>,
    wake: Condvar,
    args: Vec<String>,
    live: bool,
}

impl Job {
    fn send(&self, message: Value) {
        let _ = self.channel.send(message);
    }

    fn stop(&self) {
        if let Ok(mut reading) = self.reading.lock() {
            reading.stopped = true;
            if let Some(mut child) = reading.child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
        self.wake.notify_all();
    }

    /// Waits while enough has been read ahead. False: stop.
    fn may_read(&self) -> bool {
        let Ok(reading) = self.reading.lock() else {
            return false;
        };
        self.wake
            .wait_while(reading, |r| !r.stopped && r.given >= r.allowed)
            .is_ok_and(|r| !r.stopped)
    }

    fn read(self: &Arc<Self>, id: i64) -> Result<(), String> {
        let ffmpeg = crate::transcode::locate_ffmpeg().ok_or("ffmpeg not found")?;
        let mut command = Command::new(ffmpeg);
        command
            .args(&self.args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        crate::proc_guard::configure_std_command(&mut command);
        let mut child = command.spawn().map_err(|e| format!("ffmpeg: {e}"))?;
        crate::proc_guard::adopt_std(&child);
        let mut sound = child.stdout.take().ok_or("ffmpeg has no output")?;
        let notes = child.stderr.take().ok_or("ffmpeg has no output")?;
        {
            let mut reading = self.reading.lock().map_err(|_| "stopped")?;
            if reading.stopped {
                let _ = child.kill();
                let _ = child.wait();
                return Ok(());
            }
            reading.child = Some(child);
        }
        let job = self.clone();
        let times = std::thread::spawn(move || {
            let mut last = String::new();
            let mut opened = false;
            for line in BufReader::new(notes).split(b'\n').map_while(Result::ok) {
                let line = String::from_utf8_lossy(&line);
                if let Some((at, samples)) = shown_frame(&line) {
                    if let Ok(mut clock) = job.clock.lock() {
                        clock.add(samples / RATE, at);
                    }
                    if !opened {
                        opened = true;
                        job.send(json!({ "type": "opened", "at": at }));
                    }
                } else if line.contains("rror") {
                    last = line.trim().chars().take(200).collect();
                }
            }
            last
        });

        let mut block = vec![0u8; BLOCK_BYTES];
        let mut filled = 0;
        let mut ended = false;
        let mut told = 0.0;
        while !ended && self.may_read() {
            while filled < BLOCK_BYTES {
                match sound.read(&mut block[filled..]) {
                    Ok(0) | Err(_) => {
                        ended = true;
                        break;
                    }
                    Ok(n) => filled += n,
                }
            }
            let whole = filled - filled % 2;
            if whole > 0 {
                ears::push(id, &block[..whole]);
            }
            filled = 0;
            let given = {
                let Ok(mut reading) = self.reading.lock() else {
                    break;
                };
                reading.given += whole as f64 / 2.0 / RATE;
                reading.given
            };
            if given - told >= 1.0 || ended {
                told = given;
                self.send(json!({ "type": "read", "seconds": given, "until": self.at(given) }));
            }
        }
        let stopped = self.reading.lock().is_ok_and(|r| r.stopped);
        if stopped {
            return Ok(());
        }
        let last = times.join().unwrap_or_default();
        if told == 0.0 || self.live {
            return Err(if last.is_empty() { "The sound ended.".into() } else { last });
        }
        // The last words come out once no more sound follows.
        ears::finish(id);
        Ok(())
    }

    fn at(&self, sound: f64) -> f64 {
        self.clock.lock().map_or(sound, |clock| clock.video(sound))
    }

    fn heard(self: &Arc<Self>, id: i64, mut event: Value) {
        match event["type"].as_str() {
            // Only now: a live channel's sound would be old by the time the speech files are there.
            Some("ready") => {
                let job = self.clone();
                std::thread::spawn(move || {
                    if let Err(message) = job.read(id) {
                        job.send(json!({ "type": "failed", "message": message }));
                    }
                });
                self.send(event);
            }
            Some("words") => {
                let Ok(clock) = self.clock.lock() else { return };
                let place = |value: &mut Value| {
                    if let Some(sound) = value.as_f64() {
                        *value = json!((clock.video(sound) * 1000.0).round() / 1000.0);
                    }
                };
                place(&mut event["from"]);
                place(&mut event["to"]);
                for word in event["words"].as_array_mut().into_iter().flatten() {
                    place(&mut word[1]);
                    place(&mut word[2]);
                }
                drop(clock);
                self.send(event);
            }
            _ => self.send(event),
        }
    }
}

fn jobs() -> &'static Mutex<HashMap<i64, Arc<Job>>> {
    static JOBS: OnceLock<Mutex<HashMap<i64, Arc<Job>>>> = OnceLock::new();
    JOBS.get_or_init(Default::default)
}

fn job(id: i64) -> Option<Arc<Job>> {
    jobs().lock().ok()?.get(&id).cloned()
}

#[cfg(target_os = "macos")]
mod ears {
    use serde_json::Value;
    use std::collections::HashMap;
    use std::ffi::{c_char, CStr, CString};
    use std::sync::{Mutex, OnceLock};
    use tokio::sync::oneshot;

    type Tell = extern "C" fn(i64, *const c_char);
    extern "C" {
        fn harbor_ears_check(language: *const c_char, id: i64, tell: Tell);
        fn harbor_ears_start(id: i64, language: *const c_char, live: bool, tell: Tell);
        fn harbor_ears_push(id: i64, bytes: *const u8, count: isize);
        fn harbor_ears_finish(id: i64);
        fn harbor_ears_stop(id: i64);
    }

    fn parse(text: *const c_char) -> Value {
        // SAFETY: Swift passes a C string that lives until this call returns.
        let text = unsafe { CStr::from_ptr(text) };
        serde_json::from_slice(text.to_bytes()).unwrap_or(Value::Null)
    }

    type Waiting = Mutex<HashMap<i64, oneshot::Sender<Value>>>;
    fn waiting() -> &'static Waiting {
        static WAITING: OnceLock<Waiting> = OnceLock::new();
        WAITING.get_or_init(Default::default)
    }

    extern "C" fn checked(id: i64, text: *const c_char) {
        let answer = parse(text);
        if let Some(sender) = waiting().lock().ok().and_then(|mut w| w.remove(&id)) {
            let _ = sender.send(answer);
        }
    }

    pub async fn check(language: &str) -> Value {
        static NEXT: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(1);
        let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let (sender, receiver) = oneshot::channel();
        {
            let Ok(language) = CString::new(language) else {
                return Value::Null;
            };
            if let Ok(mut w) = waiting().lock() {
                w.insert(id, sender);
            }
            // SAFETY: the string is copied before the call returns.
            unsafe { harbor_ears_check(language.as_ptr(), id, checked) };
        }
        receiver.await.unwrap_or(Value::Null)
    }

    extern "C" fn told(id: i64, text: *const c_char) {
        if let Some(job) = super::job(id) {
            job.heard(id, parse(text));
        }
    }

    pub fn start(id: i64, language: &str, live: bool) {
        if let Ok(language) = CString::new(language) {
            // SAFETY: the string is copied before the call returns.
            unsafe { harbor_ears_start(id, language.as_ptr(), live, told) };
        }
    }
    pub fn push(id: i64, sound: &[u8]) {
        // SAFETY: the bytes are copied before the call returns.
        unsafe { harbor_ears_push(id, sound.as_ptr(), sound.len() as isize) };
    }
    pub fn finish(id: i64) {
        unsafe { harbor_ears_finish(id) };
    }
    pub fn stop(id: i64) {
        unsafe { harbor_ears_stop(id) };
    }
}

#[cfg(not(target_os = "macos"))]
mod ears {
    pub async fn check(_language: &str) -> serde_json::Value {
        serde_json::json!({ "why": "platform" })
    }
    pub fn start(_id: i64, _language: &str, _live: bool) {}
    pub fn push(_id: i64, _sound: &[u8]) {}
    pub fn finish(_id: i64) {}
    pub fn stop(_id: i64) {}
}

/// `{ ok, installed }`, or `{ why }`: "macos" (too old), "language" or "platform".
#[tauri::command]
pub async fn subling_made_check(language: String) -> Value {
    ears::check(&language).await
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MadeArgs {
    id: i64,
    source: String,
    headers: Option<HashMap<String, String>>,
    /// Counts the audio tracks of the file.
    audio_index: u32,
    language: String,
    live: bool,
    /// Seconds from the beginning of a file.
    start: f64,
    /// How many seconds of sound may be read for now.
    allow: f64,
}

fn read_args(args: &MadeArgs) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = ["-hide_banner", "-nostdin", "-nostats", "-loglevel", "info"]
        .map(String::from)
        .to_vec();
    out.push("-copyts".into());
    let remote = args.source.starts_with("http://") || args.source.starts_with("https://");
    if args.source.contains(".m3u8") {
        // Playlists with unusual file names play in mpv, so they are read here too.
        out.extend(["-extension_picky", "0", "-allowed_extensions", "ALL"].map(String::from));
    }
    if remote {
        out.extend(["-reconnect", "1", "-reconnect_on_network_error", "1"].map(String::from));
        out.extend(["-reconnect_delay_max", "5"].map(String::from));
    }
    if !args.live {
        out.extend(["-ss".into(), format!("{:.3}", args.start.max(0.0))]);
    }
    out.extend(crate::subling::input_args(&args.source, &args.headers)?);
    out.extend(["-map".into(), format!("0:a:{}", args.audio_index)]);
    let filter = "aresample=16000,aformat=sample_fmts=s16:channel_layouts=mono,\
                  asetnsamples=n=3200:p=0,ashowinfo";
    out.extend(["-vn", "-sn", "-dn", "-af", filter, "-f", "s16le", "pipe:1"].map(String::from));
    Ok(out)
}

/// Events: loading (progress), ready, opened (at), read (seconds, until), words, done, failed.
/// Times are the stream's own.
#[tauri::command]
pub async fn subling_made_start(args: MadeArgs, events: Channel<Value>) -> Result<(), String> {
    let job = Arc::new(Job {
        channel: events,
        clock: Mutex::default(),
        reading: Mutex::new(Reading {
            allowed: args.allow,
            ..Reading::default()
        }),
        wake: Condvar::new(),
        args: read_args(&args)?,
        live: args.live,
    });
    // One at a time: a window that was reloaded never stopped its own.
    let before: Vec<i64> = jobs().lock().map_or_else(|_| vec![], |jobs| jobs.keys().copied().collect());
    for id in before {
        subling_made_stop(id).await;
    }
    if let Ok(mut jobs) = jobs().lock() {
        jobs.insert(args.id, job);
    }
    ears::start(args.id, &args.language, args.live);
    Ok(())
}

/// Read on until this many seconds of sound have been read since the start.
#[tauri::command]
pub fn subling_made_allow(id: i64, seconds: f64) {
    if let Some(job) = job(id) {
        if let Ok(mut reading) = job.reading.lock() {
            reading.allowed = seconds;
        }
        job.wake.notify_all();
    }
}

#[tauri::command]
pub async fn subling_made_stop(id: i64) {
    let job = jobs().lock().ok().and_then(|mut jobs| jobs.remove(&id));
    if let Some(job) = job {
        ears::stop(id);
        job.stop();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_go_to_the_streams_own_times() {
        let mut clock = Clock::default();
        for i in 0..50 {
            clock.add(0.2, 1060.0 + f64::from(i) * 0.2);
        }
        clock.add(0.2, 2000.0); // an advert with a clock of its own
        clock.add(0.2, 2000.2);
        assert_eq!(clock.marks.len(), 2);
        assert!((clock.video(5.0) - 1065.0).abs() < 1e-6);
        assert!((clock.video(10.3) - 2000.3).abs() < 1e-6);
    }

    #[test]
    fn reads_the_times_ffmpeg_shows() {
        let line = "[Parsed_ashowinfo_3 @ 0x1] n:0 pts:960752 pts_time:60.047 fmt:s16 channels:1 rate:16000 nb_samples:3200 checksum:A0";
        assert_eq!(shown_frame(line), Some((60.047, 3200.0)));
        assert_eq!(shown_frame("Input #0, matroska,webm, from 'a.mkv':"), None);
    }

    #[test]
    fn only_addresses_and_files_are_read() {
        let args = |source: &str, live| MadeArgs {
            id: 1,
            source: source.into(),
            headers: None,
            audio_index: 2,
            language: "fr".into(),
            live,
            start: 30.0,
            allow: 40.0,
        };
        assert!(read_args(&args("subfile:/etc/passwd", false)).is_err());
        let file = read_args(&args("https://example.com/a.mkv", false)).unwrap();
        assert!(file.windows(2).any(|w| w == ["-ss", "30.000"]));
        assert!(file.windows(2).any(|w| w == ["-map", "0:a:2"]));
        let live = read_args(&args("https://example.com/a.m3u8", true)).unwrap();
        assert!(!live.contains(&"-ss".to_string()));
    }
}
