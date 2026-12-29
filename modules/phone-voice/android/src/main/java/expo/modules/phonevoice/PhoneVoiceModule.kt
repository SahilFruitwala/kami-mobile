package expo.modules.phonevoice

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import java.util.Locale
import java.util.UUID

class RenderCancelledException : CodedException("ERR_CANCELLED", "The audio was cancelled", null)

class RenderFailedException(message: String, cause: Throwable? = null) : CodedException("ERR_RENDER", message, cause)

private const val INIT_MS = 15_000L
private const val PIECE_MS = 60_000L

/** Saves speech made by the phone's own voices as one audio file. One render at a time. */
class PhoneVoiceModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val lock = Mutex()
  private var engine: TextToSpeech? = null

  /** Bumped to cancel: a render carries on only while the number is still its own. */
  @Volatile private var run = 0

  /** The piece being spoken: its id, and whether it worked. */
  @Volatile private var piece: Pair<String, CompletableDeferred<Boolean>>? = null

  override fun definition() = ModuleDefinition {
    Name("PhoneVoice")

    Events("onProgress")

    AsyncFunction("render") Coroutine { blocks: List<String>, voice: String?, output: String ->
      val mine = cancel()
      lock.withLock { withContext(Dispatchers.IO) { render(mine, blocks, voice, output) } }
    }

    AsyncFunction("cancel") {
      cancel()
      Unit
    }

    OnDestroy {
      cancel()
      engine?.shutdown()
      engine = null
    }
  }

  @Synchronized
  private fun cancel(): Int {
    run++
    engine?.stop()
    piece?.second?.complete(false)
    return run
  }

  private suspend fun render(mine: Int, blocks: List<String>, voice: String?, output: String): Map<String, Any> {
    check(mine)
    val file = File(Uri.parse(output).path ?: throw RenderFailedException("Bad output path"))
    val tts = engine ?: open().also { engine = it }
    tts.language = Locale.getDefault()
    voice?.let { name -> tts.voices?.firstOrNull { it.name == name }?.let(tts::setVoice) }

    val scratch = File(context.cacheDir, "phone-voice-${UUID.randomUUID()}.wav")
    val starts = ArrayList<Double>(blocks.size)
    try {
      WavWriter(file).use { wav ->
        blocks.forEachIndexed { index, text ->
          if (text.any(Char::isLetterOrDigit)) {
            wav.gap()
            starts.add(wav.seconds)
            for (part in split(text, TextToSpeech.getMaxSpeechInputLength())) {
              check(mine)
              // A piece the voice can't read is skipped.
              if (speak(tts, part, scratch)) wav.append(scratch)
              check(mine)
            }
          } else {
            starts.add(wav.seconds)
          }
          sendEvent("onProgress", Bundle().apply { putDouble("progress", (index + 1.0) / blocks.size) })
        }
        if (wav.seconds == 0.0) throw RenderFailedException("This voice could not read the article")
        return mapOf("duration" to wav.seconds, "starts" to starts)
      }
    } catch (e: Throwable) {
      file.delete()
      throw if (e is CodedException) e else RenderFailedException(e.message ?: "Could not save the audio", e)
    } finally {
      scratch.delete()
    }
  }

  private fun check(mine: Int) {
    if (mine != run) throw RenderCancelledException()
  }

  private suspend fun open(): TextToSpeech {
    val ready = CompletableDeferred<Boolean>()
    val tts = TextToSpeech(context) { status -> ready.complete(status == TextToSpeech.SUCCESS) }
    if (withTimeoutOrNull(INIT_MS) { ready.await() } != true) {
      tts.shutdown()
      throw RenderFailedException("This phone has no text-to-speech voice set up")
    }
    tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
      override fun onStart(id: String) = Unit
      override fun onDone(id: String) = done(id, true)
      override fun onStop(id: String, interrupted: Boolean) = done(id, false)

      @Deprecated("Deprecated in Java")
      override fun onError(id: String) = done(id, false)
      override fun onError(id: String, errorCode: Int) = done(id, false)
    })
    return tts
  }

  private fun done(id: String, ok: Boolean) {
    piece?.takeIf { it.first == id }?.second?.complete(ok)
  }

  private suspend fun speak(tts: TextToSpeech, text: String, into: File): Boolean {
    val id = UUID.randomUUID().toString()
    val result = CompletableDeferred<Boolean>()
    piece = id to result
    into.delete()
    if (tts.synthesizeToFile(text, Bundle(), into, id) != TextToSpeech.SUCCESS) return false
    return withTimeoutOrNull(PIECE_MS) { result.await() } ?: false
  }
}

/** Cut text the engine would refuse for its length, at the end of a sentence or a word. */
internal fun split(text: String, max: Int): List<String> {
  val parts = ArrayList<String>()
  var rest = text
  while (rest.length > max) {
    val head = rest.substring(0, max)
    val cut = listOf(head.lastIndexOf(". ") + 1, head.lastIndexOf(' ')).firstOrNull { it > max / 2 } ?: max
    parts.add(rest.substring(0, cut))
    rest = rest.substring(cut).trimStart()
  }
  if (rest.isNotEmpty()) parts.add(rest)
  return parts
}
