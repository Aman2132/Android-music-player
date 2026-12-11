package expo.modules.riffvoice

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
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
  private var activeClip: MediaPlayer? = null
  private var ready = false
  private var initializing = false
  private var pendingText: String? = null
  private var pendingOnComplete: (() -> Unit)? = null
  private val completionCallbacks = mutableMapOf<String, () -> Unit>()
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
                  val cb = synchronized(lock) { utteranceId?.let { completionCallbacks.remove(it) } }
                  cb?.invoke()
                }

                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                  isSpeaking = false
                  quietUntilMs = SystemClock.elapsedRealtime() + 200L
                  val cb = synchronized(lock) { utteranceId?.let { completionCallbacks.remove(it) } }
                  cb?.invoke()
                }

                override fun onError(utteranceId: String?, errorCode: Int) {
                  isSpeaking = false
                  quietUntilMs = SystemClock.elapsedRealtime() + 200L
                  val cb = synchronized(lock) { utteranceId?.let { completionCallbacks.remove(it) } }
                  cb?.invoke()
                }
              })
            }
            val queued = pendingText
            val queuedCb = pendingOnComplete
            pendingText = null
            pendingOnComplete = null
            if (!queued.isNullOrBlank()) {
              speakInternal(queued, queuedCb)
            }
          } else {
            ready = false
            tts = null
            val queuedCb = pendingOnComplete
            pendingText = null
            pendingOnComplete = null
            queuedCb?.invoke()
          }
        }
      }
    }
  }

  fun playHelloSir(context: Context, onComplete: (() -> Unit)? = null) {
    val appContext = context.applicationContext
    try {
      val afd = appContext.resources.openRawResourceFd(R.raw.riff_hello_sir)
      if (afd == null) {
        speak(appContext, "Hello, sir.", onComplete)
        return
      }
      var completed = false
      val finish = {
        synchronized(lock) {
          if (!completed) {
            completed = true
            isSpeaking = false
            quietUntilMs = SystemClock.elapsedRealtime() + 350L
            try { activeClip?.release() } catch (_: Exception) { }
            activeClip = null
            onComplete?.invoke()
          }
        }
      }
      synchronized(lock) {
        try { activeClip?.stop() } catch (_: Exception) { }
        try { activeClip?.release() } catch (_: Exception) { }
        val player = MediaPlayer().apply {
          setAudioAttributes(
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_MEDIA)
              .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
              .build(),
          )
          setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
          afd.close()
          setOnCompletionListener { finish() }
          setOnErrorListener { _, _, _ ->
            finish()
            true
          }
          prepare()
        }
        activeClip = player
        isSpeaking = true
        quietUntilMs = SystemClock.elapsedRealtime() + 2500L
        player.start()
      }
    } catch (_: Exception) {
      speak(appContext, "Hello, sir.", onComplete)
    }
  }

  fun speak(context: Context, text: String, onComplete: (() -> Unit)? = null) {
    val clean = text.trim()
    if (clean.isEmpty()) {
      onComplete?.invoke()
      return
    }
    synchronized(lock) {
      if (!ready) {
        pendingText = clean
        pendingOnComplete = onComplete
        if (tts == null && !initializing) {
          init(context)
        }
        return
      }
      speakInternal(clean, onComplete)
    }
  }

  private fun speakInternal(text: String, onComplete: (() -> Unit)? = null) {
    val engine = tts
    if (engine == null) {
      onComplete?.invoke()
      return
    }
    val id = "riff-tts-${utteranceSeq.incrementAndGet()}"
    if (onComplete != null) {
      completionCallbacks[id] = onComplete
    }
    isSpeaking = true
    quietUntilMs = SystemClock.elapsedRealtime() + 2500L
    val result = engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id)
    if (result != TextToSpeech.SUCCESS) {
      isSpeaking = false
      quietUntilMs = SystemClock.elapsedRealtime() + 200L
      completionCallbacks.remove(id)?.invoke()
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
      pendingOnComplete = null
      completionCallbacks.clear()
      ready = false
      initializing = false
      isSpeaking = false
      quietUntilMs = 0L
      try {
        activeClip?.stop()
        activeClip?.release()
      } catch (_: Exception) {
      }
      activeClip = null
      try {
        tts?.stop()
        tts?.shutdown()
      } catch (_: Exception) {
      }
      tts = null
    }
  }
}
