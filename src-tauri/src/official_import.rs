//! Harbor Plus has its own bundle id, so macOS gives it its own empty folders. On its very first
//! launch it starts from a copy of the official Harbor's data (settings, themes, profiles,
//! sign-ins, history), taken before the web view opens. The official app's files are only read.

use std::path::{Path, PathBuf};

const PLUS: &str = "io.github.dynnx.harborplus";
/// The test build (feature `check`) has folders of its own, so checks never touch real ones.
const CHECK: &str = "io.github.dynnx.harborplus.check";
const OFFICIAL: &str = "app.harbor";
/// Logs, crash reports and half-finished work belong to the app that made them.
const LEFT_BEHIND: &[&str] = &[
    "crash-recovery",
    "game-preparation",
    "game-setup",
    "game-torrents",
    "harbor-mpv.log",
    "harbor-subs",
    "settings.json.before-subling",
];

fn copy_tree(from: &Path, to: &Path, skip: &[&str]) -> std::io::Result<()> {
    std::fs::create_dir_all(to)?;
    for entry in std::fs::read_dir(from)? {
        let entry = entry?;
        let name = entry.file_name();
        let text = name.to_string_lossy();
        // SQLite builds its shared-memory file again from the log beside the database.
        if skip.contains(&text.as_ref()) || text.ends_with("-shm") {
            continue;
        }
        let kind = entry.file_type()?;
        if kind.is_dir() {
            copy_tree(&entry.path(), &to.join(&name), &[])?;
        } else if kind.is_file() {
            // A clone on APFS: instant, and no extra space.
            std::fs::copy(entry.path(), to.join(&name))?;
        }
    }
    Ok(())
}

/// Copies into a folder beside `to` and renames it, so a copy cut short is never taken for a whole one.
fn copy_whole(from: &Path, to: &Path, skip: &[&str]) -> std::io::Result<()> {
    let half = to.with_extension("importing");
    let _ = std::fs::remove_dir_all(&half);
    copy_tree(from, &half, skip)?;
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::rename(&half, to)
}

fn import(library: &Path, plus: &str) -> std::io::Result<bool> {
    let data = |id: &str| -> PathBuf { library.join("Application Support").join(id) };
    let web = |id: &str| -> PathBuf { library.join("WebKit").join(id).join("WebsiteData") };
    if data(plus).exists() || web(plus).exists() || !data(OFFICIAL).is_dir() {
        return Ok(false);
    }
    if web(OFFICIAL).is_dir() {
        std::fs::create_dir_all(library.join("WebKit").join(plus))?;
        copy_whole(&web(OFFICIAL), &web(plus), &[])?;
    }
    // Last: this folder is what says the copy is done.
    copy_whole(&data(OFFICIAL), &data(plus), LEFT_BEHIND)?;
    Ok(true)
}

pub fn run(identifier: &str) {
    if identifier != PLUS && identifier != CHECK {
        return;
    }
    let Some(home) = std::env::var_os("HOME") else {
        return;
    };
    match import(&Path::new(&home).join("Library"), identifier) {
        Ok(true) => eprintln!("[harbor::import] started from the official Harbor's data"),
        Ok(false) => {}
        Err(error) => eprintln!("[harbor::import] failed: {error}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn library(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("harbor-import-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("Application Support/app.harbor/harbor-subs")).unwrap();
        std::fs::create_dir_all(dir.join("WebKit/app.harbor/WebsiteData/Default")).unwrap();
        std::fs::write(
            dir.join("Application Support/app.harbor/settings.json"),
            "{}",
        )
        .unwrap();
        std::fs::write(dir.join("WebKit/app.harbor/WebsiteData/Default/salt"), "s").unwrap();
        std::fs::write(
            dir.join("WebKit/app.harbor/WebsiteData/Default/a.sqlite3-shm"),
            "x",
        )
        .unwrap();
        std::fs::write(
            dir.join("WebKit/app.harbor/WebsiteData/Default/a.sqlite3-wal"),
            "x",
        )
        .unwrap();
        dir
    }

    #[test]
    fn copies_once_and_leaves_the_original() {
        let lib = library("once");
        assert!(import(&lib, PLUS).unwrap());
        let data = lib.join("Application Support").join(PLUS);
        let web = lib.join("WebKit").join(PLUS).join("WebsiteData/Default");
        assert!(data.join("settings.json").is_file());
        assert!(!data.join("harbor-subs").exists());
        assert!(web.join("salt").is_file() && web.join("a.sqlite3-wal").is_file());
        assert!(!web.join("a.sqlite3-shm").exists());
        std::fs::write(data.join("settings.json"), "mine").unwrap();
        assert!(!import(&lib, PLUS).unwrap());
        assert_eq!(
            std::fs::read_to_string(data.join("settings.json")).unwrap(),
            "mine"
        );
        assert_eq!(
            std::fs::read_to_string(lib.join("Application Support/app.harbor/settings.json"))
                .unwrap(),
            "{}"
        );
    }

    #[test]
    fn nothing_to_copy_is_fine() {
        let lib = library("none");
        std::fs::remove_dir_all(lib.join("Application Support/app.harbor")).unwrap();
        assert!(!import(&lib, PLUS).unwrap());
    }
}
