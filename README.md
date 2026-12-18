<div align="center">

<img src="docs/google-tv/icon.png" width="110" alt="Harbor icon">

# Harbor for Google TV

Movies, shows, anime, manga, sports and live TV from the Stremio addons you choose, made for the remote.

[**Install**](#install) · [**Harbor for Apple TV**](https://github.com/dynnx/HarborTV) · [**Harbor for iPhone and iPad**](https://github.com/dynnx/Harbor-iOS) · [**Harbor Plus for Mac**](https://github.com/dynnx/HarborMac) · [**Harbor Server**](https://github.com/dynnx/HarborServer)

<img src="docs/google-tv/home.jpg" width="90%" alt="Home">

<img src="docs/google-tv/shows.jpg" width="44%" alt="Shows"> <img src="docs/google-tv/anime.jpg" width="44%" alt="Anime">

</div>

> [!NOTE]
> This is an unofficial version of [Harbor](https://github.com/HarborCommunity/Harbor), the desktop app, for Google TV and Android TV. Please report problems with it [here](https://github.com/dynnx/HarborGoogleTV/issues), not there.

## The Harbor apps

| Device | App | Get it |
| --- | --- | --- |
| Google TV, Android TV | **Harbor for Google TV** (you are here) | [Install](#install) |
| Mac | [Harbor Plus for Mac](https://github.com/dynnx/HarborMac) | [Install](https://github.com/dynnx/HarborMac#install) |
| iPhone, iPad | [Harbor for iPhone and iPad](https://github.com/dynnx/Harbor-iOS) | [Install](https://github.com/dynnx/Harbor-iOS#install) |
| Apple TV | [Harbor for Apple TV](https://github.com/dynnx/HarborTV) | [Install](https://github.com/dynnx/HarborTV#install) |
| Any browser, from your own computer | [Harbor Server](https://github.com/dynnx/HarborServer) | [Install](https://github.com/dynnx/HarborServer#install) |
| Windows, Linux | [Harbor](https://github.com/HarborCommunity/Harbor), the original | [Releases](https://github.com/HarborCommunity/Harbor/releases) |

Have an iPhone too? It becomes the [remote for your TV](#use-your-iphone-as-the-remote).

## Install

You need a TV, stick or box with Google TV or Android TV, and about 500 MB free. Harbor isn't on Google Play, so pick one of these:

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
   github.com/dynnx/HarborGoogleTV/releases/latest/download/HarborGoogleTV.apk
   ```

4. Choose **Install**, then **Open**. Afterwards Downloader offers to delete the file; say yes, Harbor doesn't need it.

Later, Harbor finds new versions itself: pick **Public** or **Beta** in **Settings > Interface > Updates**. Your settings stay.

If the TV says the app isn't compatible, it only runs 64-bit apps. Use `HarborGoogleTV-64bit.apk` at the end of the address instead.

### B. One command, from a computer

Once, on the TV:

1. Open **Settings > System > About** and press OK on **Android TV OS build** seven times.
2. Open **Settings > System > Developer options** and turn on **Wireless debugging**.

Then, with the computer on the same Wi-Fi, paste this in Terminal:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/dynnx/HarborGoogleTV/google-tv/install.sh)"
```

It finds your TV, downloads Harbor, installs it and opens it. The first time it asks for the pairing code the TV shows. Run the same line again to update. When you're done, you can turn Wireless debugging off.

## First five minutes

Harbor walks you through this the first time. Every step can be skipped.

1. **Sign in to Stremio** to bring your addons and library, or add addons by link.
2. **Add a free [TMDB key](https://www.themoviedb.org/settings/api)** for more rows and better artwork.
3. **Link a debrid service** (Real-Debrid, AllDebrid, Premiumize, Debrid-Link or TorBox) if your addons return torrents. Without one, Harbor downloads the torrent on the TV itself: slower, and other people in the torrent can see your internet address.

Tired of typing with the remote? Harbor can take links, keys and text from your iPhone.

## What's inside

- **Player:** ExoPlayer, using the TV's own video chip. Subtitles with search and sync, skip intro, next episode, and switching to another version of the same video.
- **Rooms:** Home, movies, shows, anime, kids, calendar and your library.
- **Live TV:** your M3U or Xtream playlists with a programme guide, and free channel lists you can choose to add.
- **Sports:** live scores, schedules, standings, match pages and esports.
- **Manga** on the big screen.
- **Together:** watch in sync with friends.
- **The same on every device:** sign in with GitHub and your profiles, themes, teams and settings follow you. With a passphrase only you know, keys, sign-ins, addons and extensions come along too, encrypted.
- **Your Stremio library,** with Continue Watching.

## Use your iPhone as the remote

1. Install [Harbor for iPhone](https://github.com/dynnx/Harbor-iOS).
2. Open Harbor on both, on the same Wi-Fi. On the iPhone, open **Settings > TV remote** and choose your TV.
3. Type the code the TV shows. You only do this once.

The remote moves around Harbor, types in Search and controls what is playing. Harbor has to be open on the TV; the remote does not control other apps.

## Privacy

There is no telemetry, and your keys stay on the TV. Like the desktop app, it uses Harbor's community server for a few things, such as artwork lists and signing in to some services. [Harbor's privacy notes](https://github.com/HarborCommunity/Harbor#privacy) say which. The iPhone remote stays on your own Wi-Fi.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "App not installed" | Free up space. If you had a Harbor from somewhere else, uninstall it first |
| Play Protect warns about an unknown app | Harbor isn't on Google Play, so Google doesn't know it. You decide: **Install anyway** continues |
| A 4K movie doesn't play in 4K | Cheaper sticks have no 4K video chip. Harbor picks a version the TV can play when there is one |
| A movie plays without sound | Its sound is DTS or TrueHD only, which many TVs can't play. Pick another version |
| A title has no streams | Add an addon that has it. Harbor comes without content addons |
| `install.sh` finds no TV | Same Wi-Fi? Awake? Turn Wireless debugging off and on |

Still stuck? [Open an issue](https://github.com/dynnx/HarborGoogleTV/issues).

## For developers

This is a fork of [Harbor](https://github.com/HarborCommunity/Harbor), so the desktop code is here too. The TV app is `index-tv.html`, its screens are in `src/views/big-picture`, and the Android parts (player, iPhone link, remote keys) are in `android-tv`.

You need Node, [pnpm](https://pnpm.io), Rust, Java 21 and the Android SDK with its NDK.

```bash
rustup target add armv7-linux-androideabi aarch64-linux-android
pnpm install
android-tv/build-apk.sh
```

The APKs land in `build/android-tv`. `./install.sh --apk build/android-tv/HarborGoogleTV.apk` puts one on your TV. Releases are signed with their own key, so a TV that has a release needs it uninstalled before it takes your build.

To work on the screens in a browser, run `pnpm dev --mode android` and open `http://127.0.0.1:1420/index-tv.html`. Arrow keys, Enter and Escape stand in for the remote.

## Credits and license

[MIT](LICENSE). Harbor is made by [HarborCommunity](https://github.com/HarborCommunity/Harbor) and its contributors; this version adds to their work. Playback on the TV is [ExoPlayer](https://github.com/androidx/media) (Apache 2.0), and torrents are [librqbit](https://github.com/ikatson/rqbit) (Apache 2.0). See [THIRD-PARTY-NOTICES.txt](src-tauri/THIRD-PARTY-NOTICES.txt).

Harbor hosts no media and comes with no content addons. Use it with media you have the right to watch. It is not affiliated with Stremio or Google.
