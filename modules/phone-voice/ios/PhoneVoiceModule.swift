import AVFoundation
import ExpoModulesCore

internal final class RenderCancelledException: Exception {
  override var code: String { "ERR_CANCELLED" }
  override var reason: String { "The audio was cancelled" }
}

internal final class RenderFailedException: GenericException<String> {
  override var code: String { "ERR_RENDER" }
  override var reason: String { param }
}

/// Saves speech made by the phone's own voices as one audio file. One render at a time.
public final class PhoneVoiceModule: Module {
  private var job: RenderJob?

  public func definition() -> ModuleDefinition {
    Name("PhoneVoice")

    Events("onProgress")

    AsyncFunction("render") { (blocks: [String], voice: String?, output: URL, promise: Promise) in
      self.job?.cancel()
      let job = RenderJob(
        blocks: blocks,
        voice: voice.flatMap { AVSpeechSynthesisVoice(identifier: $0) },
        output: output,
        onProgress: { [weak self] in self?.sendEvent("onProgress", ["progress": $0]) },
        onEnd: { result in
          switch result {
          case .success(let audio):
            promise.resolve(["duration": audio.duration, "starts": audio.starts])
          case .failure(let error):
            promise.reject(error)
          }
        })
      self.job = job
      job.start()
    }.runOnQueue(.main)

    AsyncFunction("cancel") {
      self.job?.cancel()
      self.job = nil
    }.runOnQueue(.main)

    OnDestroy {
      self.job?.cancel()
    }
  }
}

private final class RenderJob {
  struct Audio {
    let duration: Double
    /// Where each block starts, in seconds.
    let starts: [Double]
  }

  /// Silence between blocks, in seconds.
  private static let gap = 0.35
  /// A block that gives no audio for this long is skipped: some voices say nothing about text they can't read.
  private static let stall = 15.0

  private let blocks: [String]
  private let voice: AVSpeechSynthesisVoice?
  private let output: URL
  private let onProgress: (Double) -> Void
  private let onEnd: (Result<Audio, Exception>) -> Void

  private let synthesizer = AVSpeechSynthesizer()
  /// Everything below is touched only on this queue.
  private let queue = DispatchQueue(label: "kami.phone-voice")
  private var file: AVAudioFile?
  private var frames: AVAudioFramePosition = 0
  private var starts: [Double] = []
  private var index = -1
  private var ended = false
  private var watchdog: DispatchWorkItem?

  init(
    blocks: [String], voice: AVSpeechSynthesisVoice?, output: URL,
    onProgress: @escaping (Double) -> Void, onEnd: @escaping (Result<Audio, Exception>) -> Void
  ) {
    self.blocks = blocks
    self.voice = voice
    self.output = output
    self.onProgress = onProgress
    self.onEnd = onEnd
  }

  func start() {
    queue.async { self.next() }
  }

  func cancel() {
    queue.async { self.end(.failure(RenderCancelledException())) }
  }

  private var seconds: Double {
    guard let file else { return 0 }
    return Double(frames) / file.processingFormat.sampleRate
  }

  private func next() {
    guard !ended else { return }
    index += 1
    if index > 0 { onProgress(Double(index) / Double(blocks.count)) }
    guard index < blocks.count else { return finish() }

    let text = blocks[index]
    guard text.rangeOfCharacter(from: .alphanumerics) != nil else {
      starts.append(seconds)
      return next()
    }
    do {
      try writeGap()
    } catch {
      return end(.failure(RenderFailedException(error.localizedDescription)))
    }
    starts.append(seconds)

    let mine = index
    watch(mine)
    DispatchQueue.main.async {
      let utterance = AVSpeechUtterance(string: text)
      if let voice = self.voice { utterance.voice = voice }
      self.synthesizer.write(utterance) { [weak self] buffer in
        self?.queue.async { self?.receive(buffer, for: mine) }
      }
    }
  }

  private func receive(_ buffer: AVAudioBuffer, for block: Int) {
    // A block can report its end more than once.
    guard !ended, block == index, let pcm = buffer as? AVAudioPCMBuffer else { return }
    // An empty buffer marks the end of the utterance.
    guard pcm.frameLength > 0 else { return next() }
    watch(block)
    do {
      let file = try openFile(for: pcm.format)
      try file.write(from: pcm)
      frames += AVAudioFramePosition(pcm.frameLength)
    } catch {
      end(.failure(RenderFailedException(error.localizedDescription)))
    }
  }

  private func openFile(for format: AVAudioFormat) throws -> AVAudioFile {
    if let file { return file }
    let settings: [String: Any] = [
      AVFormatIDKey: kAudioFormatMPEG4AAC,
      AVSampleRateKey: format.sampleRate,
      AVNumberOfChannelsKey: format.channelCount,
      AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
    ]
    let opened = try AVAudioFile(
      forWriting: output, settings: settings, commonFormat: format.commonFormat, interleaved: format.isInterleaved)
    file = opened
    return opened
  }

  private func writeGap() throws {
    guard let file, frames > 0 else { return }
    let format = file.processingFormat
    let count = AVAudioFrameCount(format.sampleRate * Self.gap)
    guard let silence = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count) else { return }
    silence.frameLength = count
    for buffer in UnsafeMutableAudioBufferListPointer(silence.mutableAudioBufferList) {
      if let data = buffer.mData { memset(data, 0, Int(buffer.mDataByteSize)) }
    }
    try file.write(from: silence)
    frames += AVAudioFramePosition(count)
  }

  private func watch(_ block: Int) {
    watchdog?.cancel()
    let item = DispatchWorkItem { [weak self] in
      guard let self, !self.ended, block == self.index else { return }
      self.next()
    }
    watchdog = item
    queue.asyncAfter(deadline: .now() + Self.stall, execute: item)
  }

  private func finish() {
    guard frames > 0 else { return end(.failure(RenderFailedException("This voice could not read the article"))) }
    let audio = Audio(duration: seconds, starts: starts)
    // Letting go of the file writes its header.
    file = nil
    end(.success(audio))
  }

  private func end(_ result: Result<Audio, Exception>) {
    guard !ended else { return }
    ended = true
    watchdog?.cancel()
    file = nil
    if case .failure = result { try? FileManager.default.removeItem(at: output) }
    DispatchQueue.main.async { self.synthesizer.stopSpeaking(at: .immediate) }
    onEnd(result)
  }
}
