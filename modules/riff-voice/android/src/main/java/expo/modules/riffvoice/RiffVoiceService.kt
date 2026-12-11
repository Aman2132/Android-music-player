package expo.modules.riffvoice

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import java.util.concurrent.atomic.AtomicInteger

/** Explicitly enabled microphone foreground service with persistent background & native Media3 integration. */
class RiffVoiceService : Service() {
  companion object {
    private const val PLAYER_SERVICE_CLASS = "expo.modules.resonanceplayer.ResonancePlaybackService"
    private const val ACTION_RIFF_STATE = "expo.modules.resonanceplayer.RIFF_STATE"
    private const val ACTION_RIFF_COMMAND = "expo.modules.resonanceplayer.RIFF_COMMAND"
    const val ACTION_SET_MODE = "expo.modules.riffvoice.SET_MODE"

    private val recognitionLock = Any()
    @Volatile private var activeRecorder: AudioRecord? = null
    @Volatile private var activeInstance: RiffVoiceService? = null
    @Volatile private var capturingWakeWord = false
    @Volatile private var customVocabulary: List<String> = emptyList()
    @Volatile private var vocabularyVersion: Int = 0
    @Volatile private var wakeWord: String = CommandGate.DEFAULT_WAKE_WORD
    @Volatile private var wakeWordVersion: Int = 0
    @Volatile private var voiceFeedbackEnabled: Boolean = true
    @Volatile private var standbyMode: Boolean = false

    fun updateVocabulary(words: List<String>) {
      val clean = words.asSequence()
        .map { it.trim().lowercase() }
        .filter { it.length >= 2 && it.all { ch -> ch in 'a'..'z' || ch in '0'..'9' || ch == '\'' } }
        .distinct()
        .take(600)
        .toList()
      customVocabulary = clean
      vocabularyVersion++
    }

    fun updateWakeWord(word: String) {
      val clean = CommandGate.normalizeWakeWord(word)
      if (clean != wakeWord) {
        wakeWord = clean
        wakeWordVersion++
      }
    }

    fun updateVoiceFeedback(enabled: Boolean) {
      voiceFeedbackEnabled = enabled
    }

    fun updateStandbyMode(standby: Boolean, context: Context? = null) {
      val changed = standbyMode != standby
      standbyMode = standby
      val instance = activeInstance
      if (instance != null && changed) {
        instance.handler.post { instance.applyModeChange() }
      } else if (instance == null && context != null && changed) {
        // Service not running yet; flag will be picked up when started.
      }
    }

    /** Captures one spoken English word (~2.6s) to use as a custom wake word. */
    fun captureSpokenWakeWord(context: Context): String {
      capturingWakeWord = true
      try {
        activeRecorder?.stop()
      } catch (_: Exception) {
      }
      synchronized(recognitionLock) {
        var model: Model? = null
        var recognizer: Recognizer? = null
        var capture: AudioRecord? = null
        try {
          model = Model(RiffModel.directory(context).absolutePath)
          recognizer = Recognizer(model, 16000f)
          val size = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
          check(size > 0) { "Microphone unavailable" }
          capture = AudioRecord.Builder()
            .setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
            .setAudioFormat(
              AudioFormat.Builder()
                .setSampleRate(16000)
                .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .build(),
            )
            .setBufferSizeInBytes(maxOf(size * 2, 6400))
            .build()
          check(capture.state == AudioRecord.STATE_INITIALIZED) { "Microphone busy" }
          capture.startRecording()
          RiffChime.playWake()

          val buffer = ShortArray(1600)
          val deadline = SystemClock.elapsedRealtime() + 2800L
          var heard = ""
          while (SystemClock.elapsedRealtime() < deadline) {
            val count = capture.read(buffer, 0, buffer.size)
            if (count <= 0) continue
            if (recognizer.acceptWaveForm(buffer, count)) {
              val text = JSONObject(recognizer.result).optString("text").trim()
              if (text.isNotEmpty()) {
                heard = text
                break
              }
            } else {
              val partial = JSONObject(recognizer.partialResult).optString("partial").trim()
              if (partial.isNotEmpty()) heard = partial
            }
          }
          if (heard.isEmpty()) {
            heard = JSONObject(recognizer.finalResult).optString("text").trim()
          }
          val word = heard.lowercase()
            .replace(Regex("[^a-z\\s]"), " ")
            .trim()
            .split(Regex("\\s+"))
            .firstOrNull { it.length >= 2 }
          check(!word.isNullOrBlank()) { "Could not hear a clear word. Try again." }
          RiffChime.playConfirm()
          return word
        } finally {
          capturingWakeWord = false
          try { capture?.stop() } catch (_: Exception) { }
          capture?.release()
          recognizer?.close()
          model?.close()
        }
      }
    }
  }

  private val handler = Handler(Looper.getMainLooper())
  private lateinit var audio: AudioManager
  @Volatile private var running = false
  @Volatile private var recorder: AudioRecord? = null
  @Volatile private var activeDeviceId: Int? = null
  @Volatile private var usingHeadset = false
  private val routeEpoch = AtomicInteger(0)
  private var worker: Thread? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var previousMode = AudioManager.MODE_NORMAL
  private var routeChanged = false
  private var previousCommunicationDevice: AudioDeviceInfo? = null
  private var inputName = "Microphone"
  private var autoHeadset = true
  @Volatile private var listeningUntil = 0L

  private val timeout = object : Runnable {
    override fun run() {
      if (!running) return
      if (listeningUntil != 0L && SystemClock.elapsedRealtime() >= listeningUntil) {
        listeningUntil = 0L
        RiffChime.playDismiss()
        val label = wakeWord.replaceFirstChar { it.uppercase() }
        val hint = if (standbyMode) "Timed out. Say Hey $label to try again." else "Timed out. Say $label to try again."
        emitState("armed", hint, inputName)
      }
      handler.postDelayed(this, 100)
    }
  }

  private val routeSwitchRunnable = Runnable {
    if (running) triggerRouteSwitch()
  }

  private val devices = object : AudioDeviceCallback() {
    override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
      if (!running || !autoHeadset) return
      val relevant = addedDevices.any { isHeadset(it) || it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP }
      if (!relevant) return
      if (hasHeadsetAvailable()) {
        val currentId = if (Build.VERSION.SDK_INT >= 31) findHeadsetDevice()?.id else null
        if (!usingHeadset || (currentId != null && currentId != activeDeviceId)) {
          scheduleRouteSwitch()
        }
      }
    }

    override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
      if (!running || !autoHeadset || !usingHeadset) return
      val targetId = activeDeviceId
      val disconnected = if (targetId != null) {
        removedDevices.any { it.id == targetId }
      } else {
        removedDevices.any { isHeadset(it) || it.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP } && !hasHeadsetAvailable()
      }
      if (disconnected) {
        scheduleRouteSwitch()
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    audio = getSystemService(AudioManager::class.java)
    audio.registerAudioDeviceCallback(devices, handler)
    RiffSpeaker.init(this)
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onTaskRemoved(rootIntent: Intent?) {
    if (running) {
      updateStandbyMode(true)
    }
    super.onTaskRemoved(rootIntent)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == "stop") {
      stopSelf()
      return START_NOT_STICKY
    }
    if (intent?.action == ACTION_SET_MODE) {
      val nextStandby = intent.getBooleanExtra("standby", false)
      updateStandbyMode(nextStandby)
      return if (running) START_STICKY else START_NOT_STICKY
    }
    if (running) return START_STICKY
    try {
      activeInstance = this
      standbyMode = false
      showNotification()
      autoHeadset = intent?.getBooleanExtra("headset", true) ?: true
      intent?.getStringExtra("wakeWord")?.let { updateWakeWord(it) }
      if (intent?.hasExtra("voiceFeedback") == true) {
        voiceFeedbackEnabled = intent.getBooleanExtra("voiceFeedback", true)
      }
      activeDeviceId = null
      usingHeadset = false
      listeningUntil = 0L
      running = true
      emitState("starting", "Starting offline microphone…")
      wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:Riff").apply { acquire() }
      handler.post(timeout)
      worker = Thread({ recognize() }, "RiffRecognition").apply { start() }
    } catch (error: Exception) {
      fail(error.message ?: "Could not start Riff")
    }
    return START_STICKY
  }

  private fun emitState(phase: String, message: String, input: String? = null) {
    RiffEvents.state(phase, message, input)
    try {
      val intent = Intent(ACTION_RIFF_STATE)
        .setClassName(packageName, PLAYER_SERVICE_CLASS)
        .putExtra("phase", phase)
      startService(intent)
    } catch (_: Exception) {
    }
  }

  private fun dispatchCommandToPlayer(command: String, query: String?) {
    if (RiffEvents.listener != null) {
      RiffEvents.command(command, query)
      return
    }
    try {
      val intent = Intent(ACTION_RIFF_COMMAND)
        .setClassName(packageName, PLAYER_SERVICE_CLASS)
        .putExtra("command", command)
        .putExtra("query", query ?: "")
        .putExtra("usingHeadset", usingHeadset)
        .putExtra("voiceFeedback", voiceFeedbackEnabled)
        .putExtra("fromStandby", standbyMode)
        .putExtra("asForeground", true)
      ContextCompat.startForegroundService(this, intent)
    } catch (_: Exception) {
    }
  }

  private fun scheduleRouteSwitch() {
    handler.removeCallbacks(routeSwitchRunnable)
    handler.postDelayed(routeSwitchRunnable, 700)
  }

  private fun triggerRouteSwitch() {
    routeEpoch.incrementAndGet()
    listeningUntil = 0L
    try {
      recorder?.stop()
    } catch (_: Exception) {
    }
  }

  private fun buildNotification(): android.app.Notification {
    val stop = PendingIntent.getService(this, 1, Intent(this, RiffVoiceService::class.java).setAction("stop"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 2, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val label = wakeWord.replaceFirstChar { it.uppercase() }
    val title = if (standbyMode) "$label standby — Say Hey $label" else "$label active — Say $label"
    val body = if (standbyMode) "Standby mode. Say Hey $label to wake." else "Say $label, then your command. Audio stays on this device."
    return NotificationCompat.Builder(this, "riff-microphone")
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(title)
      .setContentText(body)
      .setContentIntent(open)
      .setOngoing(true)
      .addAction(android.R.drawable.ic_media_pause, "Stop Riff", stop)
      .build()
  }

  private fun applyModeChange() {
    if (!running) return
    try {
      val manager = getSystemService(NotificationManager::class.java)
      manager.notify(4207, buildNotification())
    } catch (_: Exception) {
    }
    val label = wakeWord.replaceFirstChar { it.uppercase() }
    val msg = if (standbyMode) "Standby mode. Say Hey $label." else "Say $label, then your command."
    emitState("armed", msg, inputName)
  }

  private fun showNotification() {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel("riff-microphone", "Riff voice control", NotificationManager.IMPORTANCE_LOW))
    }
    val notification = buildNotification()
    if (Build.VERSION.SDK_INT >= 30) startForeground(4207, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
    else startForeground(4207, notification)
  }

  private fun isWiredHeadset(device: AudioDeviceInfo) = device.type in listOf(
    AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_USB_HEADSET,
  )

  private fun isBluetoothHeadset(device: AudioDeviceInfo) = device.type in listOf(
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET,
  )

  private fun isHeadset(device: AudioDeviceInfo) = isWiredHeadset(device) || isBluetoothHeadset(device)

  @Suppress("DEPRECATION")
  private fun findHeadsetDevice(): AudioDeviceInfo? {
    if (Build.VERSION.SDK_INT >= 31) {
      val hasBluetooth = ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
      return audio.availableCommunicationDevices.firstOrNull { isWiredHeadset(it) || (hasBluetooth && isBluetoothHeadset(it)) }
    }
    return audio.getDevices(AudioManager.GET_DEVICES_INPUTS).firstOrNull { isHeadset(it) }
  }

  @Suppress("DEPRECATION")
  private fun hasHeadsetAvailable(): Boolean {
    if (Build.VERSION.SDK_INT >= 31) return findHeadsetDevice() != null
    return audio.getDevices(AudioManager.GET_DEVICES_INPUTS).any { isHeadset(it) } || audio.isBluetoothA2dpOn
  }

  @Suppress("DEPRECATION")
  private fun configureRoute(): Boolean {
    if (!routeChanged) previousMode = audio.mode
    check(audio.mode == AudioManager.MODE_NORMAL || routeChanged) { "Finish the phone or voice call before enabling Riff" }
    if (!autoHeadset) {
      usingHeadset = false
      restoreRoute()
      return false
    }
    if (Build.VERSION.SDK_INT >= 31) {
      val device = findHeadsetDevice()
      if (device == null) {
        usingHeadset = false
        restoreRoute()
        return false
      }
      activeDeviceId = device.id
      if (!routeChanged) previousCommunicationDevice = audio.communicationDevice
      routeChanged = true
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      if (!audio.setCommunicationDevice(device)) {
        usingHeadset = false
        restoreRoute()
        return false
      }
      usingHeadset = true
      return true
    } else {
      if (!hasHeadsetAvailable()) {
        usingHeadset = false
        restoreRoute()
        return false
      }
      routeChanged = true
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      if (audio.isBluetoothA2dpOn) {
        audio.startBluetoothSco()
        audio.isBluetoothScoOn = true
      }
      usingHeadset = true
      return true
    }
  }

  @Suppress("DEPRECATION")
  private fun restoreRoute() {
    if (!routeChanged) return
    if (Build.VERSION.SDK_INT >= 31) {
      try {
        if (previousCommunicationDevice != null) audio.setCommunicationDevice(previousCommunicationDevice!!) else audio.clearCommunicationDevice()
      } catch (_: Exception) {
      }
    } else {
      try {
        audio.stopBluetoothSco()
        audio.isBluetoothScoOn = false
      } catch (_: Exception) {
      }
    }
    if (audio.mode == AudioManager.MODE_IN_COMMUNICATION) {
      audio.mode = previousMode
    }
    routeChanged = false
    previousCommunicationDevice = null
    activeDeviceId = null
  }

  private fun buildWakeRecognizer(model: Model, activeWake: String, fixedCommands: List<String>): Recognizer {
    val wakeGrammar = mutableListOf(activeWake, "hey $activeWake", "[unk]")
    wakeGrammar.addAll(fixedCommands)
    wakeGrammar.addAll(fixedCommands.map { "$activeWake $it" })
    wakeGrammar.addAll(fixedCommands.map { "hey $activeWake $it" })
    return Recognizer(model, 16000f, JSONArray(wakeGrammar).toString()).apply { setWords(true) }
  }

  private fun buildCommandRecognizer(model: Model, fixedCommands: List<String>): Recognizer {
    val vocab = (fixedCommands + listOf("play", "search", "find", "song", "track", "music", "by", "the", "[unk]") + customVocabulary).distinct()
    return Recognizer(model, 16000f, JSONArray(vocab).toString()).apply { setWords(true) }
  }

  private fun recognize() {
    while (running) {
      if (capturingWakeWord) {
        try { Thread.sleep(150) } catch (_: InterruptedException) { break }
        continue
      }
      synchronized(recognitionLock) {
        if (!running || capturingWakeWord) return@synchronized
        var model: Model? = null
        var wakeRecognizer: Recognizer? = null
        var commandRecognizer: Recognizer? = null
        try {
          model = Model(RiffModel.directory(this).absolutePath)
          if (!running) return@synchronized
          val fixedCommands = listOf(
            "next", "play next", "next song", "next track", "play next song", "play the next song", "play next track", "skip", "skip song", "skip track",
            "previous", "play previous", "previous song", "previous track", "play previous song", "play previous track", "go back",
            "repeat previous", "repeat the previous song", "play the previous song",
            "repeat", "repeat song", "repeat track", "restart", "restart song", "play again", "start over",
            "pause", "pause music", "pause song", "stop", "stop music",
            "resume", "play", "continue", "unpause", "resume music",
            "shuffle", "toggle shuffle", "shuffle on", "shuffle off",
            "cancel", "never mind",
          )
          var loadedWakeVersion = wakeWordVersion
          var loadedWakeWord = wakeWord
          wakeRecognizer = buildWakeRecognizer(model, loadedWakeWord, fixedCommands)
          var loadedVocabVersion = vocabularyVersion
          commandRecognizer = buildCommandRecognizer(model, fixedCommands)
          val gate = CommandGate(loadedWakeWord)
          val buffer = ShortArray(3200)

          while (running && !capturingWakeWord) {
            val epoch = routeEpoch.get()
            val wantsHeadset = configureRoute()
            val attemptStartedAt = SystemClock.elapsedRealtime()
            var capture: AudioRecord? = null
            var noise: NoiseSuppressor? = null
            try {
              val size = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
              check(size > 0) { "Microphone does not support 16 kHz recording" }
              capture = AudioRecord.Builder()
                .setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
                .setAudioFormat(AudioFormat.Builder().setSampleRate(16000).setChannelMask(AudioFormat.CHANNEL_IN_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
                .setBufferSizeInBytes(maxOf(size * 2, 6400)).build()
              check(capture.state == AudioRecord.STATE_INITIALIZED) { "Microphone unavailable; another app may be using it" }
              val preferred = audio.getDevices(AudioManager.GET_DEVICES_INPUTS).firstOrNull {
                if (wantsHeadset) isHeadset(it) else it.type == AudioDeviceInfo.TYPE_BUILTIN_MIC
              }
              if (preferred != null) capture.setPreferredDevice(preferred)
              try {
                if (NoiseSuppressor.isAvailable()) noise = NoiseSuppressor.create(capture.audioSessionId)?.apply { enabled = true }
              } catch (_: Exception) {
              }
              recorder = capture
              activeRecorder = capture
              if (!running || routeEpoch.get() != epoch || capturingWakeWord) continue
              capture.startRecording()
              check(capture.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Microphone could not start" }
              var routeVerified = false

              while (running && routeEpoch.get() == epoch && !capturingWakeWord) {
                val count = capture.read(buffer, 0, buffer.size)
                if (!running || routeEpoch.get() != epoch || capturingWakeWord) break
                check(count >= 0) { "Microphone stopped or became unavailable" }
                if (count == 0) continue
                val now = SystemClock.elapsedRealtime()

                if (!routeVerified && (!wantsHeadset || now - attemptStartedAt >= 3000)) {
                  val routed = capture.routedDevice
                  if (wantsHeadset && (routed == null || !isHeadset(routed))) {
                    usingHeadset = false
                    restoreRoute()
                    break
                  }
                  if (routed != null) {
                    activeDeviceId = routed.id
                  }
                  val label = routed?.productName?.toString()?.takeIf { it.isNotBlank() } ?: "Headset"
                  inputName = if (wantsHeadset) "Headset microphone: $label" else "Phone microphone"
                  routeVerified = true
                  val wakeLabel = loadedWakeWord.replaceFirstChar { it.uppercase() }
                  handler.post { if (running) emitState("armed", "Say $wakeLabel, then your command.", inputName) }
                }

                if (Build.VERSION.SDK_INT >= 29 && capture.activeRecordingConfiguration?.isClientSilenced == true) {
                  error("Android silenced the microphone, possibly for a call. Enable Riff again when it is available.")
                }

                if (loadedWakeVersion != wakeWordVersion) {
                  loadedWakeVersion = wakeWordVersion
                  loadedWakeWord = wakeWord
                  gate.setWakeWord(loadedWakeWord)
                  wakeRecognizer?.close()
                  wakeRecognizer = buildWakeRecognizer(model, loadedWakeWord, fixedCommands)
                }

                gate.standbyMode = standbyMode
                gate.expire(now)
                if (RiffSpeaker.isSpeaking || now < RiffSpeaker.quietUntilMs) continue
                if (!routeVerified) {
                  wakeRecognizer?.acceptWaveForm(buffer, count)
                  continue
                }

                val inCommandWindow = listeningUntil != 0L && now < listeningUntil
                val activeRecognizer = if (inCommandWindow) {
                  if (loadedVocabVersion != vocabularyVersion) {
                    commandRecognizer?.close()
                    commandRecognizer = buildCommandRecognizer(model, fixedCommands)
                    loadedVocabVersion = vocabularyVersion
                  }
                  commandRecognizer ?: wakeRecognizer!!
                } else {
                  wakeRecognizer!!
                }

                val final = activeRecognizer.acceptWaveForm(buffer, count)
                if (!final) {
                  if (inCommandWindow) {
                    val partial = JSONObject(activeRecognizer.partialResult).optString("partial").trim()
                    if (partial.isNotEmpty() && partial != "[unk]") {
                      gate.extendWhileSpeaking(now)
                      listeningUntil = gate.deadline
                    }
                  }
                  continue
                }

                val json = JSONObject(activeRecognizer.result)
                val results = json.optJSONArray("result") ?: continue
                val words = (0 until results.length()).map {
                  val word = results.getJSONObject(it)
                  CommandGate.Word(word.optString("word"), word.optDouble("conf", 0.0))
                }
                val decision = gate.accept(words, now)
                val deadline = gate.deadline
                if (decision.wake && decision.command == null) {
                  commandRecognizer?.reset()
                }
                val wakeDisplay = loadedWakeWord.replaceFirstChar { it.uppercase() }
                handler.post {
                  if (!running) return@post
                  if (decision.command != null) {
                    val command = decision.command
                    listeningUntil = 0L
                    emitState(
                      "armed",
                      when (command) {
                        "cancel" -> "Cancelled. Say $wakeDisplay to retry."
                        "play_query" -> "Playing ${decision.query ?: "song"}."
                        else -> "${command.replaceFirstChar { it.uppercase() }} requested. Say $wakeDisplay for another command."
                      },
                      inputName,
                    )
                    if (command == "cancel") {
                      RiffChime.playDismiss()
                    } else {
                      dispatchCommandToPlayer(command, decision.query)
                      RiffChime.playConfirm()
                    }
                  } else if (decision.wake) {
                    if (decision.standbyWake) {
                      listeningUntil = SystemClock.elapsedRealtime() + 5000L
                      emitState("listening", "Hello sir — listening…", inputName)
                      RiffSpeaker.playHelloSir(this@RiffVoiceService) {
                        handler.post {
                          if (running && listeningUntil != 0L) {
                            val freshDeadline = SystemClock.elapsedRealtime() + CommandGate.COMMAND_WINDOW_MS
                            listeningUntil = freshDeadline
                            gate.extendWhileSpeaking(SystemClock.elapsedRealtime())
                          }
                        }
                      }
                    } else {
                      listeningUntil = deadline
                      emitState("listening", "Listening…", inputName)
                      RiffChime.playWake()
                    }
                  }
                }
              }
            } finally {
              try { capture?.stop() } catch (_: Exception) { }
              noise?.release()
              capture?.release()
              recorder = null
              activeRecorder = null
            }
          }
        } catch (error: Exception) {
          if (running && !capturingWakeWord) handler.post { fail(error.message ?: "Voice recognition stopped") }
        } finally {
          commandRecognizer?.close()
          wakeRecognizer?.close()
          model?.close()
        }
      }
    }
  }

  private fun fail(message: String) {
    if (!running && RiffEvents.snapshot["phase"] == "error") return
    emitState("error", message)
    stopSelf()
  }

  override fun onDestroy() {
    activeInstance = null
    running = false
    listeningUntil = 0L
    usingHeadset = false
    handler.removeCallbacksAndMessages(null)
    audio.unregisterAudioDeviceCallback(devices)
    try { recorder?.stop() } catch (_: Exception) { }
    worker?.let { thread ->
      thread.interrupt()
      try { thread.join(1500) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
    }
    worker = null
    activeRecorder = null
    restoreRoute()
    wakeLock?.let { if (it.isHeld) it.release() }
    if (RiffEvents.snapshot["phase"] != "error") emitState("off", "Riff is off")
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
