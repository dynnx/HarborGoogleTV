<div align="center">

<img src="docs/google-tv/icon.png" width="110" alt="Harbor icon">

# Harbor Plus for Mac

The Harbor you know on the Mac, with the same themes and settings, plus Subling, more sports, more manga, free live channels and your iPhone as the remote.

[**Build it**](#build-it) · [**What's added**](#whats-added) · [**Harbor for Apple TV**](https://github.com/dynnx/HarborTV) · [**Harbor for iPhone and iPad**](https://github.com/dynnx/Harbor-iOS) · [**Harbor for Google TV**](https://github.com/dynnx/HarborGoogleTV)

<img src="docs/mac/sports.jpg" width="90%" alt="Sports">

<img src="docs/mac/manga.jpg" width="44%" alt="Manga"> <img src="docs/mac/subling.jpg" width="44%" alt="Subling">

</div>

> [!NOTE]
> This is an unofficial version of [Harbor](https://github.com/HarborCommunity/Harbor). It is a separate app: it sits beside the official Harbor and never changes it.

## Build it

You need a Mac with Apple silicon, Xcode, [Homebrew](https://brew.sh), Node and [Rust](https://rustup.rs).

```bash
brew install mpv pkg-config meson ninja libarchive
scripts/mac-build.sh
```

The app lands in `build-mac/Harbor Plus.app`. Add `--install` to put it in Applications. The first build takes a while because it builds the video player too.

**Already use Harbor?** The first time Harbor Plus opens, it starts with a copy of your themes, profiles, sign-ins and history. After that, each app keeps its own.

## What's added

- **Subling in the player.** Click a word in the subtitles for its meaning, with translations under the line and cards to learn from. Your words, cards and reader have their own page. Turn it on or off with <kbd>Shift</kbd> <kbd>U</kbd>.
- **Sports:** only your teams, winter sports calendars, win probability, shot maps, injuries, esports rankings and replays, highlights, and alerts before games.
- **Manga:** one catalogue over all your sources, a choice of source for each title, new chapters, reading stats, and extensions by link.
- **Live TV:** free channel lists you can choose to add.
- **Your iPhone as the remote.** See below.
- **Around the app:** offline mode, kids pages that follow the profile's age, a PIN for manga and settings, and a festive look.

Nothing is added to your channels or manga sources until you say yes.

## Use your iPhone as the remote

1. On the Mac, open **Settings > Remotes** and turn on **Let iPhones find this computer**. If macOS asks about devices on your network, allow it.
2. On the iPhone, open [Harbor](https://github.com/dynnx/Harbor-iOS), go to **Settings > TV remote** and choose your Mac. Both need the same Wi-Fi.
3. Type the code the Mac shows. You only do this once.

It is off until you turn it on.

## Subling's keys

While Subling shows the subtitles, a few keys are its own:

| Key | What it does |
| --- | --- |
| <kbd>A</kbd> / <kbd>D</kbd> | Previous or next line |
| <kbd>S</kbd> | Play the line again |
| <kbd>Q</kbd> | Make a card |
| <kbd>B</kbd> | Bookmark the line |
| <kbd>1</kbd> to <kbd>4</kbd> over a word | How well you know it |

Prefer Harbor's keys? Switch this off in **Settings**, with the other subtitle options.

## For developers

- `scripts/mac-build.sh --check` builds a test copy with its own data that a script can ask questions, see `src-tauri/src/check_door.rs`.
- Subling's files in `public/subling` come from its own project. Update them with `scripts/vendor-subling.mjs` and leave them as they are; everything that fits them into Harbor is in `public/subling/host` and `src/lib/subling`.
- `src-tauri/src/phone_link.rs` and `src/lib/tv-link` are the iPhone remote, the same one the TV apps have.
- The Google TV app is in here too, in `android-tv`. Its own home is [HarborGoogleTV](https://github.com/dynnx/HarborGoogleTV).

## Credits and license

[MIT](LICENSE). Harbor is made by [HarborCommunity](https://github.com/HarborCommunity/Harbor) and its contributors; this version adds to their work. [Subling](https://github.com/dynnx/Subling) is MIT too.

Harbor hosts no media and comes with no content addons. Use it with media you have the right to watch. It is not affiliated with Stremio or Apple.
