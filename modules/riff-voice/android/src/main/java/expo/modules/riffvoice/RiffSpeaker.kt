package expo.modules.riffvoice

import android.content.Context
import android.media.AudioAttributes
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger

/** Selects the highest-quality offline English TTS voice and tracks speaking windows to avoid mic self-echo. */
internal object RiffSpeaker {
  private val lock = Any()
  private var tts: TextToSpeech? = null
  private var ready = false
  private var initializing = false
  private var pendingText: String? = null
  private val utteranceSeq = AtomicInteger(0)

  @Volatile var isSpeaking: Boolean = false
    private set

  @Volatile var quietUntilMs: Long = 0L
    private set

  fun init(context: Context) {
    synchronized(lock) {
      if (tts != null || initializing) return
      initializing = true
      val appContext = context.applicationContext
      tts = TextToSpeech(appContext) { status ->
        synchronized(lock) {
          initializing = false
          if (status == TextToSpeech.SUCCESS) {
            ready = true
            tts?.let { engine ->
              engine.setAudioAttributes(
                AudioAttributes.Builder()
                  .setUsage(AudioAttributes.USAGE_MEDIA)
                  .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                  .build(),
              )
              engine.setSpeechRate(1.06f)
              engine.setPitch(1.0f)
              selectBestOfflineEnglishVoice(engine)
              engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {
                  isSpeaking = true
                }

                override fun onDone(utteranceId: String?) {
                  isSpeaking = false
                  quietUntilMs = SystemClock.elapsedRealtime() + 400L
                }

                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                  isSpeaking = false
                  quietUntilMs = SystemClock.elapsedRealtime() + 200L
                }

                override fun onError(utteranceId: String?, errorCode: Int) {
                  isSpeaking = false
                  quietUntilMs = SystemClock.elapsedRealtime() + 200L
                }
              })
            }
            val queued = pendingText
            pendingText = null
            if (!queued.isNullOrBlank()) {
              speakInternal(queued)
            }
          } else {
            ready = false
            tts = null
          }
        }
      }
    }
  }

  fun speak(context: Context, text: String) {
    val clean = text.trim()
    if (clean.isEmpty()) return
    synchronized(lock) {
      if (!ready) {
        pendingText = clean
        if (tts == null && !initializing) {
          init(context)
        }
        return
      }
      speakInternal(clean)
    }
  }

  private fun speakInternal(text: String) {
    val engine = tts ?: return
    val id = "riff-tts-${utteranceSeq.incrementAndGet()}"
    isSpeaking = true
    quietUntilMs = SystemClock.elapsedRealtime() + 2500L
    val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
    if (result != TextToSpeech.SUCCESS) {
      isSpeaking = false
      quietUntilMs = SystemClock.elapsedRealtime() + 200L
    }
  }

  private fun selectBestOfflineEnglishVoice(engine: TextToSpeech) {
    try {
      val voices = engine.voices
      val best = voices
        ?.filter { voice ->
          voice.locale.language.equals("en", ignoreCase = true) &&
            !voice.isNetworkConnectionRequired &&
            !voice.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
        }
        ?.maxByOrNull { scoreVoice(it) }
      if (best != null) {
        engine.voice = best
      } else {
        engine.language = Locale.US
      }
    } catch (_: Exception) {
      try {
        engine.language = Locale.US
      } catch (_: Exception) {
      }
    }
  }

  private fun scoreVoice(voice: Voice): Int {
    var score = 0
    if (voice.locale == Locale.US) score += 20
    score += when (voice.quality) {
      Voice.QUALITY_VERY_HIGH -> 40
      Voice.QUALITY_HIGH -> 30
      Voice.QUALITY_NORMAL -> 10
      else -> 0
    }
    if (voice.latency <= Voice.LATENCY_NORMAL) score += 5
    return score
  }

  fun shutdown() {
    synchronized(lock) {
      pendingText = null
      ready = false
      initializing = false
      isSpeaking = false
      quietUntilMs = 0L
      try {
        tts?.stop()
        tts?.shutdown()
      } catch (_: Exception) {
      }
      tts = null
    }
  }
}
