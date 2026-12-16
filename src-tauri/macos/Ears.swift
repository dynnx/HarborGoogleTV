import AVFoundation
import Foundation
import Speech

// Subtitles made from the sound: Apple's speech recognition on this Mac, for src/subling_made.rs.
// Nothing goes out and nothing is kept. The same recognizer as Subling's own Mac app and Harbor on
// Apple TV use. Times are seconds of sound since the start.

typealias Tell = @convention(c) (Int64, UnsafePointer<CChar>) -> Void

private func tell(_ callback: Tell, _ id: Int64, _ message: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: message),
          let text = String(data: data, encoding: .utf8) else { return }
    text.withCString { callback(id, $0) }
}

/// Can this Mac listen to a language, and are its speech files here? Answers once.
@_cdecl("harbor_ears_check")
public func harborEarsCheck(_ language: UnsafePointer<CChar>, _ id: Int64, _ callback: @escaping @convention(c) (Int64, UnsafePointer<CChar>) -> Void) {
    let language = String(cString: language)
    Task {
        guard #available(macOS 26, *) else { return tell(callback, id, ["why": "macos"]) }
        guard let module = await EarsModule.make(language, live: false) else { return tell(callback, id, ["why": "language"]) }
        let missing = (try? await EarsModule.request(module)) ?? nil
        tell(callback, id, ["ok": true, "installed": missing == nil])
    }
}

private let jobsLock = NSLock()
nonisolated(unsafe) private var jobs: [Int64: EarsJob] = [:]

/// Starts listening. Events: loading (progress), ready, words, failed, done.
@_cdecl("harbor_ears_start")
public func harborEarsStart(_ id: Int64, _ language: UnsafePointer<CChar>, _ live: Bool, _ callback: @escaping @convention(c) (Int64, UnsafePointer<CChar>) -> Void) {
    let job = EarsJob(language: String(cString: language), live: live) { tell(callback, id, $0) }
    jobsLock.withLock { jobs[id] = job }
    job.start()
}

/// 16 kHz mono 16-bit samples.
@_cdecl("harbor_ears_push")
public func harborEarsPush(_ id: Int64, _ bytes: UnsafePointer<UInt8>, _ count: Int) {
    jobsLock.withLock { jobs[id] }?.push(Data(bytes: bytes, count: count))
}

/// No more sound: what was heard so far is finished.
@_cdecl("harbor_ears_finish")
public func harborEarsFinish(_ id: Int64) {
    jobsLock.withLock { jobs[id] }?.finish()
}

@_cdecl("harbor_ears_stop")
public func harborEarsStop(_ id: Int64) {
    jobsLock.withLock { jobs.removeValue(forKey: id) }?.cancel()
}

private final class EarsJob: @unchecked Sendable {
    private let language: String
    private let live: Bool
    private let send: ([String: Any]) -> Void
    private let sound: AsyncStream<Data>
    private let feed: AsyncStream<Data>.Continuation
    private var task: Task<Void, Never>?

    init(language: String, live: Bool, send: @escaping ([String: Any]) -> Void) {
        self.language = language
        self.live = live
        self.send = send
        (sound, feed) = AsyncStream<Data>.makeStream()
    }

    func push(_ data: Data) { feed.yield(data) }
    func finish() { feed.finish() }
    func cancel() {
        feed.finish()
        task?.cancel()
    }

    func start() {
        // Below the player's own threads: the picture comes first.
        task = Task(priority: .utility) { [self] in
            guard #available(macOS 26, *) else { return send(["type": "failed", "message": "Making subtitles needs macOS 26 or later."]) }
            do {
                try await run()
                send(["type": "done"])
            } catch is CancellationError {
            } catch {
                if !Task.isCancelled { send(["type": "failed", "message": error.localizedDescription]) }
            }
        }
    }

    @available(macOS 26, *)
    private func run() async throws {
        guard let module = await EarsModule.make(language, live: live) else {
            throw EarsFailure("Apple's speech recognition doesn't know this language.")
        }
        try await install(module)
        guard let format = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [module]) else {
            throw EarsFailure("Apple's speech recognition isn't ready. Try again in a moment.")
        }
        let toFormat = EarsSound(to: format)
        let (input, output) = AsyncStream<AnalyzerInput>.makeStream()
        // Kept in memory for a while, so going on after a jump is quick.
        let analyzer = SpeechAnalyzer(modules: [module], options: .init(priority: .utility, modelRetention: .lingering))
        let reader = Task { [self] in
            if let module = module as? SpeechTranscriber {
                for try await r in module.results { emit(r.text, r.range, r.isFinal) }
            } else if let module = module as? DictationTranscriber {
                for try await r in module.results { emit(r.text, r.range, r.isFinal) }
            }
        }
        defer {
            output.finish()
            reader.cancel()
        }
        try await analyzer.start(inputSequence: input)
        send(["type": "ready"])
        for await data in sound {
            try Task.checkCancellation()
            if let buffer = toFormat.buffer(data) { output.yield(AnalyzerInput(buffer: buffer)) }
        }
        output.finish()
        if Task.isCancelled {
            await analyzer.cancelAndFinishNow()
            throw CancellationError()
        }
        try await analyzer.finalizeAndFinishThroughEndOfInput()
        try await reader.value
    }

    @available(macOS 26, *)
    private func emit(_ text: AttributedString, _ range: CMTimeRange, _ final: Bool) {
        let words = text.runs.map { run in
            let time = run.audioTimeRange ?? range
            return [String(text[run.range].characters), time.start.seconds, time.end.seconds] as [Any]
        }.filter { ($0[1] as? Double)?.isFinite == true && ($0[2] as? Double)?.isFinite == true }
        guard range.start.seconds.isFinite, range.end.seconds.isFinite else { return }
        send(["type": "words", "final": final, "from": range.start.seconds, "to": range.end.seconds, "words": words])
    }

    /// The first time, a language's speech files come from Apple. An app may hold only a few languages at once.
    @available(macOS 26, *)
    private func install(_ module: any SpeechModule) async throws {
        var found: AssetInstallationRequest?
        do { found = try await EarsModule.request(module) } catch {
            for locale in await AssetInventory.reservedLocales { _ = await AssetInventory.release(reservedLocale: locale) }
            found = try await EarsModule.request(module)
        }
        guard let request = found else { return }
        send(["type": "loading", "progress": 0])
        let progress = Task { [self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1))
                if !Task.isCancelled { send(["type": "loading", "progress": request.progress.fractionCompleted]) }
            }
        }
        defer { progress.cancel() }
        try await request.downloadAndInstall()
    }
}

private struct EarsFailure: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

@available(macOS 26, *)
private enum EarsModule {
    static func request(_ module: any SpeechModule) async throws -> AssetInstallationRequest? {
        try await AssetInventory.assetInstallationRequest(supporting: [module])
    }

    /// The conversation model where it knows the language, else the dictation model (Russian, Arabic, Polish, Dutch…).
    static func make(_ language: String, live: Bool) async -> (any SpeechModule)? {
        let asked = Locale(identifier: locale(language))
        if SpeechTranscriber.isAvailable, let found = await SpeechTranscriber.supportedLocale(equivalentTo: asked), same(found, language) {
            return SpeechTranscriber(locale: found, transcriptionOptions: [], reportingOptions: live ? [.volatileResults, .fastResults] : [], attributeOptions: [.audioTimeRange])
        }
        if let found = await DictationTranscriber.supportedLocale(equivalentTo: asked), same(found, language) {
            return DictationTranscriber(locale: found, contentHints: [.farField], transcriptionOptions: [.punctuation],
                                        reportingOptions: live ? [.volatileResults, .frequentFinalization] : [], attributeOptions: [.audioTimeRange])
        }
        return nil
    }

    private static let preferred: [String: String] = [
        "en": "en-US", "es": "es-ES", "pt": "pt-BR", "fr": "fr-FR", "de": "de-DE", "it": "it-IT", "ja": "ja-JP", "ko": "ko-KR", "zh": "zh-CN",
        "yue": "yue-CN", "ru": "ru-RU", "ar": "ar-SA", "nl": "nl-NL", "tr": "tr-TR", "pl": "pl-PL", "sv": "sv-SE", "uk": "uk-UA", "vi": "vi-VN",
        "th": "th-TH", "id": "id-ID", "hi": "hi-IN", "no": "nb-NO", "nb": "nb-NO", "da": "da-DK", "fi": "fi-FI", "el": "el-GR", "he": "he-IL",
        "iw": "he-IL", "cs": "cs-CZ", "ro": "ro-RO", "hu": "hu-HU", "sk": "sk-SK", "hr": "hr-HR", "ca": "ca-ES", "ms": "ms-MY",
    ]
    private static func locale(_ language: String) -> String {
        let tag = language.replacingOccurrences(of: "_", with: "-")
        return preferred[tag.lowercased()] ?? tag
    }
    private static func base(_ tag: String) -> String { String(tag.lowercased().split(separator: "-").first ?? "") }
    /// The recognizer answers with the nearest locale it has, which may be another language.
    private static func same(_ found: Locale, _ language: String) -> Bool { base(found.identifier(.bcp47)) == base(locale(language)) }
}

/// 16 kHz mono 16-bit sound as the recognizer wants it (the same on every Mac seen so far).
private final class EarsSound {
    private let from = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000, channels: 1, interleaved: true)!
    private let to: AVAudioFormat
    private let converter: AVAudioConverter?

    init(to: AVAudioFormat) {
        self.to = to
        converter = to == from ? nil : AVAudioConverter(from: from, to: to)
        converter?.primeMethod = .none
    }

    func buffer(_ data: Data) -> AVAudioPCMBuffer? {
        let count = data.count / 2
        guard count > 0, let buffer = AVAudioPCMBuffer(pcmFormat: from, frameCapacity: AVAudioFrameCount(count)) else { return nil }
        buffer.frameLength = AVAudioFrameCount(count)
        data.withUnsafeBytes { raw in _ = memcpy(buffer.int16ChannelData![0], raw.baseAddress!, count * 2) }
        guard let converter else { return buffer }
        let room = AVAudioFrameCount((Double(count) * to.sampleRate / from.sampleRate).rounded(.up)) + 32
        guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: room) else { return nil }
        nonisolated(unsafe) var given = false
        converter.convert(to: out, error: nil) { _, status in
            status.pointee = given ? .noDataNow : .haveData
            given = true
            return buffer
        }
        return out.frameLength > 0 ? out : nil
    }
}
