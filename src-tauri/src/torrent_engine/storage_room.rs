//! Room on disk for streaming on Android TV.
//!
//! A TV stick has a few GB free, less than one movie. So a torrent there keeps
//! only the part around the viewer (`librqbit::set_storage_budget`), and what
//! earlier movies left behind goes before the next one starts.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use librqbit::api::TorrentIdOrHash;
use librqbit::{ManagedTorrent, Session, TorrentStatsState};

const MB: u64 = 1024 * 1024;
/// Never touched: Android misbehaves and starts clearing apps when this runs out.
const RESERVE: u64 = 500 * MB;
/// Several minutes of even a heavy Blu-ray copy, with room to rewind.
const MOST: u64 = 1536 * MB;
/// Below this a stream cannot buffer enough to play.
const LEAST: u64 = 128 * MB;
/// A player that just seeked or reconnected has no open stream for a moment.
const IN_USE: Duration = Duration::from_secs(120);

pub(super) const FULL: &str = "storage-full: not enough free space on this device to stream";

/// How much a torrent may keep, given the free space plus what it holds already.
/// `None` when that is too little to play anything.
fn budget(available: u64) -> Option<u64> {
    let room = available.saturating_sub(RESERVE).min(MOST);
    if room >= LEAST {
        return Some(room);
    }
    // Better to dip into the reserve than not to play.
    (available >= LEAST * 2).then_some(LEAST)
}

fn last_streamed() -> &'static Mutex<HashMap<String, Instant>> {
    static S: OnceLock<Mutex<HashMap<String, Instant>>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// A player asked for this torrent's bytes.
pub(super) fn note_stream(hash: &str) {
    if let Ok(mut seen) = last_streamed().lock() {
        seen.insert(hash.to_ascii_lowercase(), Instant::now());
    }
}

fn streamed_lately(hash: &str) -> bool {
    last_streamed()
        .lock()
        .ok()
        .and_then(|seen| seen.get(hash).map(|at| at.elapsed() < IN_USE))
        .unwrap_or(false)
}

fn hash_of(handle: &ManagedTorrent) -> String {
    handle.info_hash().as_string()
}

fn free_bytes(dir: &Path) -> Option<u64> {
    #[cfg(unix)]
    {
        use std::os::unix::ffi::OsStrExt;
        let name = std::ffi::CString::new(dir.as_os_str().as_bytes()).ok()?;
        let mut value = std::mem::MaybeUninit::<libc::statvfs>::uninit();
        if unsafe { libc::statvfs(name.as_ptr(), value.as_mut_ptr()) } != 0 {
            return None;
        }
        let value = unsafe { value.assume_init() };
        (value.f_bavail as u64).checked_mul(value.f_frsize as u64)
    }
    #[cfg(not(unix))]
    {
        let _ = dir;
        None
    }
}

/// What a torrent really takes up. Its files have holes, so their length says nothing.
fn bytes_on_disk(handle: &ManagedTorrent) -> u64 {
    let folder = handle.output_folder();
    let files: Vec<PathBuf> = handle
        .with_metadata(|m| {
            m.file_infos
                .iter()
                .map(|file| folder.join(&file.relative_filename))
                .collect()
        })
        .unwrap_or_default();
    files.iter().map(|path| allocated(path)).sum()
}

fn allocated(path: &Path) -> u64 {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        std::fs::metadata(path).map_or(0, |m| m.blocks() * 512)
    }
    #[cfg(not(unix))]
    {
        std::fs::metadata(path).map_or(0, |m| m.len())
    }
}

/// Before the engine opens its cache: when the disk is nearly full, start clean.
/// Nothing in the cache is worth more than being able to play.
pub(super) fn clear_if_full(dir: &Path) {
    if !cfg!(target_os = "android") {
        return;
    }
    if free_bytes(dir).is_some_and(|free| free < RESERVE + LEAST) {
        eprintln!("[torrent-engine] storage is nearly full; clearing the stream cache");
        clear_cache(dir);
    }
}

fn clear_cache(dir: &Path) {
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        if entry.file_name() == "dht.json" || entry.file_name() == "engine.json" {
            continue;
        }
        let path = entry.path();
        let removed = if path.is_dir() {
            std::fs::remove_dir_all(&path)
        } else {
            std::fs::remove_file(&path)
        };
        if let Err(error) = removed {
            eprintln!("[torrent-engine] could not clear {}: {error}", path.display());
        }
    }
}

/// Makes room for `wanted` (a torrent about to play) and sets how much it may keep.
pub(super) async fn make_room(
    session: &Arc<Session>,
    dir: &Path,
    wanted: Option<&str>,
) -> Result<(), String> {
    if !cfg!(target_os = "android") {
        return Ok(());
    }
    let wanted = wanted.map(str::to_ascii_lowercase);
    let handles: Vec<Arc<ManagedTorrent>> =
        session.with_torrents(|torrents| torrents.map(|(_, handle)| handle.clone()).collect());
    let mut held = 0;
    let mut others = Vec::new();
    for handle in handles {
        let hash = hash_of(&handle);
        let broken = matches!(handle.stats().state, TorrentStatsState::Error);
        if broken {
            // It failed for good, usually on a full disk. A fresh start is the cure.
            remove(session, &handle).await;
        } else if wanted.as_deref() == Some(hash.as_str()) {
            held = bytes_on_disk(&handle);
        } else if !streamed_lately(&hash) {
            others.push(handle);
        }
    }
    // Torrents are numbered in the order they came, so the oldest goes first.
    others.sort_by_key(|handle| handle.id());
    let Some(mut free) = free_bytes(dir) else {
        return Ok(());
    };
    for handle in others {
        if free + held >= RESERVE + MOST {
            break;
        }
        remove(session, &handle).await;
        free = free_bytes(dir).unwrap_or(free);
    }
    let Some(room) = budget(free + held) else {
        eprintln!("[torrent-engine] no room to stream: {} MB free", free / MB);
        return Err(FULL.to_string());
    };
    eprintln!(
        "[torrent-engine] {} MB free, a stream may keep {} MB",
        free / MB,
        room / MB
    );
    librqbit::set_storage_budget(room);
    Ok(())
}

async fn remove(session: &Arc<Session>, handle: &Arc<ManagedTorrent>) {
    let hash = hash_of(handle);
    match session
        .delete(TorrentIdOrHash::Hash(handle.info_hash()), true)
        .await
    {
        Ok(()) => eprintln!("[torrent-engine] removed {hash} to make room"),
        Err(error) => eprintln!("[torrent-engine] could not remove {hash}: {error:#}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_stream_keeps_what_fits_and_leaves_the_reserve() {
        assert_eq!(budget(20_000 * MB), Some(MOST));
        assert_eq!(budget(1_500 * MB), Some(1_000 * MB));
        assert_eq!(budget(RESERVE + LEAST), Some(LEAST));
    }

    #[test]
    fn a_nearly_full_device_still_plays_until_nothing_fits() {
        assert_eq!(budget(400 * MB), Some(LEAST));
        assert_eq!(budget(LEAST * 2), Some(LEAST));
        assert_eq!(budget(LEAST * 2 - 1), None);
        assert_eq!(budget(0), None);
    }

    #[test]
    fn clearing_the_cache_keeps_only_the_engine_settings() {
        let dir = std::env::temp_dir().join(format!("harbor-room-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(dir.join("Some Show")).unwrap();
        for name in ["engine.json", "dht.json", "session.json", "a.bitv", "Some Show/1.mkv"] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        clear_cache(&dir);
        let mut left: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        left.sort();
        assert_eq!(left, ["dht.json", "engine.json"]);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_torrent_being_watched_counts_as_in_use() {
        assert!(!streamed_lately("abc123"));
        note_stream("ABC123");
        assert!(streamed_lately("abc123"));
    }
}
