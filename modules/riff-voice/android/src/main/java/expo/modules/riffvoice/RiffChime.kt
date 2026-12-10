package expo.modules.riffvoice

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlin.math.sin

/** Synthesizes crisp, zero-asset notification chimes for Riff voice events. */
internal object RiffChime {
  private const val SAMPLE_RATE = 44100

  private data class ToneNote(
    val freqHz: Double,
    val harmonicFreqHz: Double,
    val harmonicMix: Double,
    val durationMs: Int,
    val decay: Double,
    val gain: Double,
  )

  fun playWake() {
    playAsync(
      "RiffChime-Wake",
      listOf(
        ToneNote(880.0, 1760.0, 0.25, 85, 6.5, 0.48),
        ToneNote(1318.5, 2637.0, 0.20, 190, 5.5, 0.56),
      ),
    )
  }

  fun playConfirm() {
    playAsync(
      "RiffChime-Confirm",
      listOf(
        ToneNote(1046.5, 2093.0, 0.18, 60, 7.0, 0.42),
        ToneNote(1568.0, 3136.0, 0.15, 85, 6.5, 0.48),
      ),
    )
  }

  fun playDismiss() {
    playAsync(
      "RiffChime-Dismiss",
      listOf(
        ToneNote(880.0, 1760.0, 0.12, 70, 7.0, 0.36),
        ToneNote(587.3, 1174.6, 0.10, 105, 6.0, 0.32),
      ),
    )
  }

  private fun playAsync(threadName: String, notes: List<ToneNote>) {
    Thread({
      var track: AudioTrack? = null
      try {
        val pcm = synthesize(notes)
        val byteCount = pcm.size * 2
        val attributes = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        val format = AudioFormat.Builder()
          .setSampleRate(SAMPLE_RATE)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .build()
        track = AudioTrack.Builder()
          .setAudioAttributes(attributes)
          .setAudioFormat(format)
          .setBufferSizeInBytes(byteCount)
          .setTransferMode(AudioTrack.MODE_STATIC)
          .build()
        if (track.state != AudioTrack.STATE_INITIALIZED) return@Thread
        track.write(pcm, 0, pcm.size)
        track.play()
        val totalMs = notes.sumOf { it.durationMs } + 40L
        Thread.sleep(totalMs)
      } catch (_: Exception) {
        // Ignore audio focus / interrupted errors so chimes never disrupt recognition.
      } finally {
        try {
          track?.stop()
        } catch (_: Exception) {
        }
        try {
          track?.release()
        } catch (_: Exception) {
        }
      }
    }, threadName).apply {
      isDaemon = true
      start()
    }
  }

  private fun synthesize(notes: List<ToneNote>): ShortArray {
    val totalSamples = notes.sumOf { (SAMPLE_RATE * it.durationMs) / 1000 }
    val buffer = ShortArray(totalSamples)
    val attackSamples = (SAMPLE_RATE * 6) / 1000
    var offset = 0

    for (note in notes) {
      val count = (SAMPLE_RATE * note.durationMs) / 1000
      for (i in 0 until count) {
        val t = i.toDouble() / SAMPLE_RATE
        val progress = i.toDouble() / count
        val attack = if (i < attackSamples) i.toDouble() / attackSamples else 1.0
        val envelope = attack * exp(-note.decay * progress)
        val fundamental = sin(2.0 * PI * note.freqHz * t)
        val harmonic = sin(2.0 * PI * note.harmonicFreqHz * t) * note.harmonicMix
        val sample = (fundamental + harmonic) * envelope * note.gain * Short.MAX_VALUE
        buffer[offset + i] = sample.roundToInt().coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
      }
      offset += count
    }
    return buffer
  }
}
