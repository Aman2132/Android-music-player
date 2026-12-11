package expo.modules.resonanceplayer

import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer

/** Attaches hardware Equalizer and BassBoost to ExoPlayer's audio session. */
internal class ResonanceEqualizer {
  private var equalizer: Equalizer? = null
  private var bassBoost: BassBoost? = null
  private var sessionId: Int = 0
  private var currentPreset: String = "flat"

  private val presetsDb = mapOf(
    "flat" to intArrayOf(0, 0, 0, 0, 0),
    "bass" to intArrayOf(7, 5, 1, -1, 2),
    "vocal" to intArrayOf(-2, 1, 5, 4, 2),
    "club" to intArrayOf(6, 3, -2, 4, 6),
    "night" to intArrayOf(3, 2, 0, -2, -3),
    "electronic" to intArrayOf(5, 2, -1, 3, 5),
  )

  fun attach(audioSessionId: Int) {
    if (audioSessionId == 0 || audioSessionId == sessionId) {
      applyPreset(currentPreset)
      return
    }
    release()
    sessionId = audioSessionId
    try {
      equalizer = Equalizer(0, audioSessionId).apply { enabled = true }
    } catch (_: Exception) {
      equalizer = null
    }
    try {
      bassBoost = BassBoost(0, audioSessionId).apply { enabled = true }
    } catch (_: Exception) {
      bassBoost = null
    }
    applyPreset(currentPreset)
  }

  fun applyPreset(presetId: String) {
    currentPreset = presetId
    val eq = equalizer
    val curveDb = presetsDb[presetId] ?: presetsDb.getValue("flat")
    if (eq != null) {
      try {
        val bands = eq.numberOfBands.toInt()
        val range = eq.bandLevelRange
        val minLevel = range[0].toInt()
        val maxLevel = range[1].toInt()
        for (band in 0 until bands) {
          val curveIdx = if (bands <= 1) 0 else ((band.toFloat() / (bands - 1)) * (curveDb.size - 1)).toInt().coerceIn(0, curveDb.size - 1)
          val targetMb = (curveDb[curveIdx] * 100).coerceIn(minLevel, maxLevel).toShort()
          eq.setBandLevel(band.toShort(), targetMb)
        }
        eq.enabled = presetId != "flat"
      } catch (_: Exception) {
      }
    }

    val bass = bassBoost
    if (bass != null) {
      try {
        val strength: Short = when (presetId) {
          "bass" -> 650
          "club" -> 500
          "electronic" -> 450
          "night" -> 200
          else -> 0
        }
        if (bass.strengthSupported) {
          bass.setStrength(strength)
        }
        bass.enabled = strength > 0
      } catch (_: Exception) {
      }
    }
  }

  fun release() {
    sessionId = 0
    try {
      equalizer?.release()
    } catch (_: Exception) {
    }
    equalizer = null
    try {
      bassBoost?.release()
    } catch (_: Exception) {
    }
    bassBoost = null
  }
}
