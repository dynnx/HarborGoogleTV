<div align="center">

<img src="docs/google-tv/icon.png" width="110" alt="Pier icon">

# Pier for Google TV

Movies, shows, anime, manga, sports and live TV from the Stremio addons you choose, made for the remote.

[**Install**](#install) · [**Pier for Apple TV**](https://github.com/dynnx/pier-apple-tv) · [**Pier for iPhone and iPad**](https://github.com/dynnx/pier-ios) · [**Pier for Mac**](https://github.com/dynnx/pier-mac) · [**Pier Server**](https://github.com/dynnx/pier-server)

<img src="docs/google-tv/home.jpg" width="90%" alt="Home">

<img src="docs/google-tv/shows.jpg" width="44%" alt="Shows"> <img src="docs/google-tv/anime.jpg" width="44%" alt="Anime">

</div>

> [!NOTE]
> Pier is based on [Harbor](https://github.com/HarborCommunity/Harbor) by HarborCommunity (MIT license). It is not the official Harbor. Please report problems with Pier [here](https://github.com/dynnx/pier-google-tv/issues), not there.

Questions or ideas? Join [PIER Community on Discord](https://discord.gg/XyCFpTjRcE).

## The Pier apps

| Device | App | Get it |
| --- | --- | --- |
| Google TV, Android TV | **Pier for Google TV** (you are here) | [Install](#install) |
| Mac | [Pier for Mac](https://github.com/dynnx/pier-mac) | [Install](https://github.com/dynnx/pier-mac#install) |
| iPhone, iPad | [Pier for iPhone and iPad](https://github.com/dynnx/pier-ios) | [Install](https://github.com/dynnx/pier-ios#install) |
| Apple TV | [Pier for Apple TV](https://github.com/dynnx/pier-apple-tv) | [Install](https://github.com/dynnx/pier-apple-tv#install) |
| Any browser, from your own computer | [Pier Server](https://github.com/dynnx/pier-server) | [Install](https://github.com/dynnx/pier-server#install) |
| Windows, Linux | [Harbor](https://github.com/HarborCommunity/Harbor), the original | [Releases](https://github.com/HarborCommunity/Harbor/releases) |

Have an iPhone too? It becomes the [remote for your TV](#use-your-iphone-as-the-remote).

## Install

You need a TV, stick or box with Google TV or Android TV, and about 500 MB free. Pier isn't on Google Play, so pick one of these:

| | You need | Best if |
| --- | --- | --- |
| [**A. Downloader**](#a-downloader-on-the-tv) | Only the TV | You want it quick |
| [**B. One command**](#b-one-command-from-a-computer) | A Mac or Linux computer | You don't want to type on the TV |

It's free, needs no account and doesn't expire.

### A. Downloader, on the TV

1. On the TV, install **[Downloader by AFTVnews](https://play.google.com/store/apps/details?id=com.esaba.downloader)** from Google Play.
2. Let it install apps: **Settings > Apps > Security & restrictions > Unknown sources**, and turn on **Downloader**. On some TVs this is under **Settings > Privacy > Security & restrictions**.
3. Open Downloader, type this address and press **Go**:

   ```
   github.com/dynnx/pier-google-tv/releases/latest/download/Pier-GoogleTV.apk
   ```

4. Choose **Install**, then **Open**. Afterwards Downloader offers to delete the file; say yes, Pier doesn't need it.

Later, Pier finds new versions itself: pick **Public** or **Beta** in **Settings > Interface > Updates**.

Installing Pier replaces version 1.3.2 or older (Harbor for Google TV) and keeps everything in it.

If the TV says the app isn't compatible, it only runs 64-bit apps. Use `Pier-GoogleTV-64bit.apk` at the end of the address instead.

### B. One command, from a computer

Once, on the TV:

1. Open **Settings > System > About** and press OK on **Android TV OS build** seven times.
2. Open **Settings > System > Developer options** and turn on **Wireless debugging**.

Then, with the computer on the same Wi-Fi, paste this in Terminal:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/dynnx/pier-google-tv/google-tv/install.sh)"
```

It finds your TV, downloads Pier, installs it and opens it. The first time it asks for the pairing code the TV shows. Run the same line again to update. When you're done, you can turn Wireless debugging off.

## First five minutes

Pier walks you through this the first time. Every step can be skipped.

1. **Sign in to Stremio** to bring your addons and library, or add addons by link.
2. **Add a free [TMDB key](https://www.themoviedb.org/settings/api)** for more rows and better artwork.
3. **Link a debrid service** (Real-Debrid, AllDebrid, Premiumize, Debrid-Link or TorBox) if your addons return torrents. Without one, Pier downloads the torrent on the TV itself: slower, and other people in the torrent can see your internet address.

Tired of typing with the remote? Pier can take links, keys and text from your iPhone.

## What's inside

- **Player:** ExoPlayer, using the TV's own video chip. Subtitles with search and sync, skip intro, next episode, and switching to another version of the same video.
- **Rooms:** Home, movies, shows, anime, kids, calendar and your library.
- **Live TV:** your M3U or Xtream playlists with a programme guide, and free channel lists you can choose to add.
- **Sports:** live scores, schedules, standings, match pages and esports.
- **Manga** on the big screen.
- **Free books:** Project Gutenberg, Internet Archive, Open Library and Unglue.it, to read on the TV.
- **Together:** watch in sync with friends.
- **Casting** to another Pier, Chromecast, Roku and DLNA.
- **Language learning:** [Subling](https://github.com/dynnx/Subling)'s dual subtitles and word look-up, off until you turn it on, in the player under **Subtitles > Subling** or in Settings. Sign in with GitHub there and your words and cards sync with Subling on your other devices.
- **The same on every device:** sign in with GitHub and your profiles, themes, teams and settings follow you. With a passphrase only you know, keys, sign-ins, addons and extensions come along too, encrypted.
- **Your Stremio library,** with Continue Watching.

## Use your iPhone as the remote

1. Install [Pier for iPhone](https://github.com/dynnx/pier-ios).
2. Open Pier on both, on the same Wi-Fi. On the iPhone, open **Settings > TV remote** and choose your TV.
3. Type the code the TV shows. You only do this once.

The remote moves around Pier, types in Search and controls what is playing. Pier has to be open on the TV; the remote does not control other apps.

## Privacy

There is no telemetry, and your keys stay on the TV. Like the original Harbor, it uses Harbor's community server for a few things, such as artwork lists and signing in to some services. [Harbor's privacy notes](https://github.com/HarborCommunity/Harbor#privacy) say which. The iPhone remote stays on your own Wi-Fi.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "App not installed" | Free up space. If you had a Pier or Harbor from somewhere else, uninstall it first |
| Play Protect warns about an unknown app | Pier isn't on Google Play, so Google doesn't know it. You decide: **Install anyway** continues |
| A 4K movie doesn't play in 4K | Cheaper sticks have no 4K video chip. Pier picks a version the TV can play when there is one |
| A movie plays without sound | Its sound is DTS or TrueHD only, which many TVs can't play. Pick another version |
| A title has no streams | Add an addon that has it. Pier comes without content addons |
| `install.sh` finds no TV | Same Wi-Fi? Awake? Turn Wireless debugging off and on |

Still stuck? [Open an issue](https://github.com/dynnx/pier-google-tv/issues).

## For developers

This is a fork of [Harbor](https://github.com/HarborCommunity/Harbor), so the desktop code is here too. The TV app is `index-tv.html`, its screens are in `src/views/big-picture`, and the Android parts (player, iPhone link, remote keys) are in `android-tv`.

You need Node, [pnpm](https://pnpm.io), Rust, Java 21 and the Android SDK with its NDK.

```bash
rustup target add armv7-linux-androideabi aarch64-linux-android
pnpm install
android-tv/build-apk.sh
```

The APKs land in `build/android-tv`. `./install.sh --apk build/android-tv/Pier-GoogleTV.apk` puts one on your TV. Releases are signed with their own key, so a TV that has a release needs it uninstalled before it takes your build.

To work on the screens in a browser, run `pnpm dev --mode android` and open `http://127.0.0.1:1420/index-tv.html`. Arrow keys, Enter and Escape stand in for the remote.

## Credits and license

[MIT](LICENSE). Harbor is made by [HarborCommunity](https://github.com/HarborCommunity/Harbor) and its contributors; this version adds to their work. Playback on the TV is [ExoPlayer](https://github.com/androidx/media) (Apache 2.0), and torrents are [librqbit](https://github.com/ikatson/rqbit) (Apache 2.0). See [THIRD-PARTY-NOTICES.txt](src-tauri/THIRD-PARTY-NOTICES.txt).

Pier hosts no media and comes with no content addons. Use it with media you have the right to watch. It is not affiliated with Stremio or Google.
