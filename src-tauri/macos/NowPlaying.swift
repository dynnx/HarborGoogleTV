import AppKit
import MediaPlayer

// Control Center's Now Playing, the media keys and headphones, for src/media_controls.rs.

private typealias Press = @convention(c) (UnsafePointer<CChar>, Double) -> Void

private final class NowPlaying: @unchecked Sendable {
    static let shared = NowPlaying()
    private var press: Press?
    private var targets: [(MPRemoteCommand, Any)] = []
    private var info: [String: Any] = [:]
    private var artwork = ""
    private var loading: URLSessionDataTask?

    private var center: MPNowPlayingInfoCenter { .default() }

    func show(playing: Bool, title: String, subtitle: String, album: String, artwork: String, duration: Double, position: Double,
              rate: Double, live: Bool, music: Bool, previous: Bool, next: Bool, step: Double, press: @escaping Press) {
        self.press = press
        if targets.isEmpty { install() }
        let commands = MPRemoteCommandCenter.shared()
        commands.nextTrackCommand.isEnabled = next
        commands.previousTrackCommand.isEnabled = previous
        commands.changePlaybackPositionCommand.isEnabled = !live
        // With both, Control Center shows the jumps and leaves out the songs.
        commands.skipForwardCommand.isEnabled = !live && !music
        commands.skipBackwardCommand.isEnabled = !live && !music
        commands.skipForwardCommand.preferredIntervals = [NSNumber(value: step)]
        commands.skipBackwardCommand.preferredIntervals = [NSNumber(value: step)]

        info[MPMediaItemPropertyTitle] = title
        info[MPMediaItemPropertyArtist] = subtitle.isEmpty ? nil : subtitle
        info[MPMediaItemPropertyAlbumTitle] = album.isEmpty ? nil : album
        info[MPNowPlayingInfoPropertyMediaType] = (music ? MPNowPlayingInfoMediaType.audio : .video).rawValue
        info[MPNowPlayingInfoPropertyIsLiveStream] = live
        info[MPMediaItemPropertyPlaybackDuration] = duration > 0 ? duration : nil
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = live || position < 0 ? nil : position
        info[MPNowPlayingInfoPropertyPlaybackRate] = playing ? rate : 0
        info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = 1.0
        picture(artwork)
        center.nowPlayingInfo = info
        center.playbackState = playing ? .playing : .paused
    }

    func moved(to position: Double) {
        guard !targets.isEmpty else { return }
        info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = position
        center.nowPlayingInfo = info
    }

    func clear() {
        loading?.cancel()
        artwork = ""
        info = [:]
        for (command, target) in targets { command.removeTarget(target) }
        targets = []
        center.nowPlayingInfo = nil
        center.playbackState = .stopped
    }

    private func install() {
        let commands = MPRemoteCommandCenter.shared()
        func on(_ command: MPRemoteCommand, _ name: String, _ value: @escaping (MPRemoteCommandEvent) -> Double = { _ in 0 }) {
            targets.append((command, command.addTarget { [weak self] event in
                guard let press = self?.press else { return .commandFailed }
                name.withCString { press($0, value(event)) }
                return .success
            }))
        }
        on(commands.playCommand, "play")
        on(commands.pauseCommand, "pause")
        on(commands.stopCommand, "stop")
        on(commands.togglePlayPauseCommand, "playpause")
        on(commands.nextTrackCommand, "next")
        on(commands.previousTrackCommand, "previous")
        on(commands.skipForwardCommand, "skip") { ($0 as? MPSkipIntervalCommandEvent)?.interval ?? 10 }
        on(commands.skipBackwardCommand, "skip") { -(($0 as? MPSkipIntervalCommandEvent)?.interval ?? 10) }
        on(commands.changePlaybackPositionCommand, "seek") { ($0 as? MPChangePlaybackPositionCommandEvent)?.positionTime ?? 0 }
    }

    private func picture(_ address: String) {
        guard address != artwork else { return }
        artwork = address
        loading?.cancel()
        info[MPMediaItemPropertyArtwork] = nil
        guard let url = URL(string: address), ["http", "https"].contains(url.scheme) else { return }
        var request = URLRequest(url: url)
        request.timeoutInterval = 15
        loading = URLSession.shared.dataTask(with: request) { data, _, _ in
            guard let data, data.count < 20_000_000, let image = NSImage(data: data), image.size.width > 0 else { return }
            let art = Self.artwork(image)
            DispatchQueue.main.async {
                guard self.artwork == address, !self.targets.isEmpty else { return }
                self.info[MPMediaItemPropertyArtwork] = art
                self.center.nowPlayingInfo = self.info
            }
        }
        loading?.resume()
    }

    /// Made outside the main queue's closures: the system asks for the picture on a queue of its own.
    private static func artwork(_ image: NSImage) -> MPMediaItemArtwork {
        MPMediaItemArtwork(boundsSize: image.size) { _ in image }
    }
}

/// On the main thread, like the two below.
@_cdecl("harbor_now_playing_show")
public func harborNowPlayingShow(_ json: UnsafePointer<CChar>, _ press: @escaping @convention(c) (UnsafePointer<CChar>, Double) -> Void) {
    struct Item: Decodable {
        var playing: Bool, title: String, subtitle: String, album: String, artwork: String
        var duration: Double, position: Double, rate: Double, live: Bool, music: Bool, previous: Bool, next: Bool, step: Double
    }
    guard let item = try? JSONDecoder().decode(Item.self, from: Data(String(cString: json).utf8)) else { return }
    NowPlaying.shared.show(playing: item.playing, title: item.title, subtitle: item.subtitle, album: item.album, artwork: item.artwork,
                           duration: item.duration, position: item.position, rate: item.rate, live: item.live, music: item.music,
                           previous: item.previous, next: item.next, step: item.step, press: press)
}

@_cdecl("harbor_now_playing_moved")
public func harborNowPlayingMoved(_ position: Double) { NowPlaying.shared.moved(to: position) }

@_cdecl("harbor_now_playing_clear")
public func harborNowPlayingClear() { NowPlaying.shared.clear() }

/// What the system was told, for the test build.
@_cdecl("harbor_now_playing_read")
public func harborNowPlayingRead() -> UnsafeMutablePointer<CChar>? {
    let info = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
    var out: [String: Any] = ["state": MPNowPlayingInfoCenter.default().playbackState.rawValue]
    for (key, value) in info { out[key] = key == MPMediaItemPropertyArtwork ? true as Any : value }
    guard let data = try? JSONSerialization.data(withJSONObject: out) else { return nil }
    return strdup(String(decoding: data, as: UTF8.self))
}
