import CoreGraphics
import Foundation

// The screen at the video's own frame rate while it plays in full screen, for src/display_rate.rs.

/// How well a refresh rate shows a video: 0 when each picture stays for the same number of refreshes.
private func judder(_ rate: Double, _ fps: Double) -> Double {
    let times = (rate / fps).rounded()
    guard times >= 1 else { return 1 }
    return abs(rate / (times * fps) - 1)
}

/// The rate to change to, nil when the one in use is already right or none is better.
func bestRate(_ rates: [Double], now: Double, fps: Double) -> Double? {
    // 23.976 on a 24 Hz screen repeats one picture in 40 seconds: nobody sees that.
    let fine = 0.0015
    guard fps > 10, now > 0, judder(now, fps) > fine else { return nil }
    return rates.filter { $0 >= 23 && judder($0, fps) <= fine }
        .min { (judder($0, fps) > 0.0005 ? 1 : 0, -$0) < (judder($1, fps) > 0.0005 ? 1 : 0, -$1) }
}

private let lock = NSLock()
nonisolated(unsafe) private var changed: (display: CGDirectDisplayID, mode: CGDisplayMode)?

/// The screen under a point in global coordinates (top left origin). Returns the new rate, 0 when nothing changed.
@_cdecl("harbor_display_match")
public func harborDisplayMatch(_ x: Double, _ y: Double, _ fps: Double) -> Double {
    var display = CGDirectDisplayID()
    var count: UInt32 = 0
    guard CGGetDisplaysWithPoint(CGPoint(x: x, y: y), 1, &display, &count) == .success, count == 1,
          let now = CGDisplayCopyDisplayMode(display) else { return 0 }
    let options = [kCGDisplayShowDuplicateLowResolutionModes: kCFBooleanTrue] as CFDictionary
    let modes = (CGDisplayCopyAllDisplayModes(display, options) as? [CGDisplayMode] ?? []).filter {
        $0.width == now.width && $0.height == now.height && $0.pixelWidth == now.pixelWidth && $0.pixelHeight == now.pixelHeight
            && $0.isUsableForDesktopGUI()
    }
    guard let rate = bestRate(modes.map(\.refreshRate), now: now.refreshRate, fps: fps),
          let mode = modes.first(where: { $0.refreshRate == rate }) else { return 0 }
    var config: CGDisplayConfigRef?
    guard CGBeginDisplayConfiguration(&config) == .success else { return 0 }
    CGConfigureDisplayWithDisplayMode(config, display, mode, nil)
    // Only while Harbor runs: macOS puts it back by itself if Harbor is gone.
    guard CGCompleteDisplayConfiguration(config, .forAppOnly) == .success else { return 0 }
    lock.withLock { if changed == nil { changed = (display, now) } }
    return rate
}

@_cdecl("harbor_display_restore")
public func harborDisplayRestore() {
    guard let (display, mode) = lock.withLock({ () -> (CGDirectDisplayID, CGDisplayMode)? in
        defer { changed = nil }
        return changed.map { ($0.display, $0.mode) }
    }) else { return }
    var config: CGDisplayConfigRef?
    guard CGBeginDisplayConfiguration(&config) == .success else { return }
    CGConfigureDisplayWithDisplayMode(config, display, mode, nil)
    CGCompleteDisplayConfiguration(config, .forAppOnly)
}

/// For the tests in src/display_rate.rs.
@_cdecl("harbor_display_best")
public func harborDisplayBest(_ rates: UnsafePointer<Double>, _ count: Int, _ now: Double, _ fps: Double) -> Double {
    bestRate(Array(UnsafeBufferPointer(start: rates, count: count)), now: now, fps: fps) ?? 0
}
