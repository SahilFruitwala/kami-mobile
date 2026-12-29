package expo.modules.phonevoice

import java.io.Closeable
import java.io.File
import java.io.IOException
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

private const val HEADER = 44
private const val GAP_SECONDS = 0.35

/** Joins the engine's WAV files, one per piece of text, into one. */
internal class WavWriter(private val file: File) : Closeable {
  private data class Format(val channels: Int, val sampleRate: Int, val bits: Int) {
    val frameBytes get() = channels * bits / 8
    val bytesPerSecond get() = sampleRate * frameBytes
  }

  private val out = RandomAccessFile(file, "rw").apply {
    setLength(0)
    write(ByteArray(HEADER))
  }
  private var format: Format? = null
  private var bytes = 0L

  val seconds: Double
    get() = format?.let { bytes.toDouble() / it.bytesPerSecond } ?: 0.0

  /** A short silence between blocks. */
  fun gap() {
    val f = format ?: return
    write(ByteArray((f.sampleRate * GAP_SECONDS).toInt() * f.frameBytes))
  }

  fun append(wav: File) {
    RandomAccessFile(wav, "r").use { input ->
      if (input.length() < HEADER) return
      if (input.tag() != "RIFF") throw IOException("The voice gave audio in an unknown format")
      input.seek(12)
      var found: Format? = null
      while (input.filePointer + 8 <= input.length()) {
        val tag = input.tag()
        val size = input.int().toLong() and 0xffffffffL
        val body = input.filePointer
        if (tag == "fmt ") {
          val b = ByteArray(16).also(input::readFully).let { ByteBuffer.wrap(it).order(ByteOrder.LITTLE_ENDIAN) }
          if (b.getShort(0).toInt() != 1) throw IOException("The voice gave audio in an unknown format")
          found = Format(b.getShort(2).toInt(), b.getInt(4), b.getShort(14).toInt())
        } else if (tag == "data") {
          val f = found ?: throw IOException("The voice gave audio in an unknown format")
          if (format == null) format = f
          if (format != f) throw IOException("The voice changed its audio format")
          copy(input, minOf(size, input.length() - body), f.frameBytes)
          return
        }
        // Chunks are padded to an even length.
        input.seek(body + size + (size and 1))
      }
    }
  }

  private fun copy(input: RandomAccessFile, length: Long, frameBytes: Int) {
    var left = length - length % frameBytes
    val buffer = ByteArray(64 * 1024)
    while (left > 0) {
      val n = input.read(buffer, 0, minOf(left, buffer.size.toLong()).toInt())
      if (n < 0) throw IOException("The voice's audio was cut short")
      write(buffer, n)
      left -= n
    }
  }

  private fun write(data: ByteArray, length: Int = data.size) {
    out.write(data, 0, length)
    bytes += length
  }

  override fun close() {
    out.use {
      val f = format ?: return
      val header = ByteBuffer.allocate(HEADER).order(ByteOrder.LITTLE_ENDIAN)
      header.put("RIFF".toByteArray()).putInt((36 + bytes).toInt()).put("WAVE".toByteArray())
      header.put("fmt ".toByteArray()).putInt(16).putShort(1).putShort(f.channels.toShort())
      header.putInt(f.sampleRate).putInt(f.bytesPerSecond).putShort(f.frameBytes.toShort()).putShort(f.bits.toShort())
      header.put("data".toByteArray()).putInt(bytes.toInt())
      it.seek(0)
      it.write(header.array())
    }
  }
}

private fun RandomAccessFile.tag() = String(ByteArray(4).also(::readFully), Charsets.US_ASCII)

private fun RandomAccessFile.int() = Integer.reverseBytes(readInt())
