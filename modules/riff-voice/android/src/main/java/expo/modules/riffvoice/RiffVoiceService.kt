package expo.modules.riffvoice

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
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

/** Explicitly enabled microphone foreground service. Never restarts after process death. */
class RiffVoiceService : Service() {
  companion object {
    private val recognitionLock = Any()
    @Volatile private var customVocabulary: List<String> = emptyList()
    @Volatile private var vocabularyVersion: Int = 0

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
        RiffEvents.state("armed", "Timed out. Say Riff to try again.", inputName)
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

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == "stop") {
      stopSelf()
      return START_NOT_STICKY
    }
    if (running) return START_NOT_STICKY
    try {
      showNotification()
      autoHeadset = intent?.getBooleanExtra("headset", true) ?: true
      activeDeviceId = null
      usingHeadset = false
      listeningUntil = 0L
      running = true
      RiffEvents.state("starting", "Starting offline microphone…")
      wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:Riff").apply { acquire() }
      handler.post(timeout)
      worker = Thread({ recognize() }, "RiffRecognition").apply { start() }
    } catch (error: Exception) {
      fail(error.message ?: "Could not start Riff")
    }
    return START_NOT_STICKY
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

  private fun showNotification() {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(NotificationChannel("riff-microphone", "Riff voice control", NotificationManager.IMPORTANCE_LOW))
    }
    val stop = PendingIntent.getService(this, 1, Intent(this, RiffVoiceService::class.java).setAction("stop"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 2, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = NotificationCompat.Builder(this, "riff-microphone")
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle("Riff voice control is listening")
      .setContentText("Say Riff, then next or previous. Audio stays on this device.")
      .setContentIntent(open)
      .setOngoing(true)
      .addAction(android.R.drawable.ic_media_pause, "Stop Riff", stop)
      .build()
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

  private fun buildCommandRecognizer(model: Model, fixedCommands: List<String>): Recognizer {
    val vocab = (fixedCommands + listOf("play", "search", "find", "song", "track", "music", "by", "the", "[unk]") + customVocabulary).distinct()
    return Recognizer(model, 16000f, JSONArray(vocab).toString()).apply { setWords(true) }
  }

  private fun recognize() {
    synchronized(recognitionLock) {
      if (!running) return
      var model: Model? = null
      var wakeRecognizer: Recognizer? = null
      var commandRecognizer: Recognizer? = null
      try {
        model = Model(RiffModel.directory(this).absolutePath)
        if (!running) return
        val fixedCommands = listOf(
          "next", "play next", "next song", "next track", "skip",
          "previous", "play previous", "previous song", "previous track", "go back",
          "repeat previous", "repeat the previous song", "play previous song",
          "repeat", "repeat song", "repeat track", "restart", "restart song", "play again", "start over",
          "pause", "pause music", "pause song", "stop", "stop music",
          "resume", "play", "continue", "unpause", "resume music",
          "shuffle", "toggle shuffle", "shuffle on", "shuffle off",
          "cancel", "never mind",
        )
        val wakeGrammar = mutableListOf("riff", "hey riff", "[unk]")
        wakeGrammar.addAll(fixedCommands)
        wakeGrammar.addAll(fixedCommands.map { "riff $it" })
        wakeGrammar.addAll(fixedCommands.map { "hey riff $it" })
        wakeRecognizer = Recognizer(model, 16000f, JSONArray(wakeGrammar).toString()).apply { setWords(true) }
        var loadedVocabVersion = vocabularyVersion
        commandRecognizer = buildCommandRecognizer(model, fixedCommands)
        val gate = CommandGate()
        val buffer = ShortArray(3200)

        while (running) {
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
            // Effects depend on the phone/headset; an unavailable effect must not prevent capture.
            try {
              if (NoiseSuppressor.isAvailable()) noise = NoiseSuppressor.create(capture.audioSessionId)?.apply { enabled = true }
            } catch (_: Exception) {
            }
            recorder = capture
            if (!running || routeEpoch.get() != epoch) continue
            capture.startRecording()
            check(capture.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Microphone could not start" }
            var routeVerified = false

            while (running && routeEpoch.get() == epoch) {
              val count = capture.read(buffer, 0, buffer.size)
              if (!running || routeEpoch.get() != epoch) break
              check(count >= 0) { "Microphone stopped or became unavailable" }
              if (count == 0) continue
              val now = SystemClock.elapsedRealtime()

              // Bluetooth SCO establishment is asynchronous; allow a short routing grace period.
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
                handler.post { if (running) RiffEvents.state("armed", "Say Riff, then next or previous.", inputName) }
              }

              if (Build.VERSION.SDK_INT >= 29 && capture.activeRecordingConfiguration?.isClientSilenced == true) {
                error("Android silenced the microphone, possibly for a call. Enable Riff again when it is available.")
              }
              gate.expire(now)
              if (RiffSpeaker.isSpeaking || now < RiffSpeaker.quietUntilMs) continue
              if (!routeVerified) {
                wakeRecognizer.acceptWaveForm(buffer, count)
                continue
              }
              val inCommandWindow = listeningUntil != 0L && now < listeningUntil
              val activeRecognizer = if (inCommandWindow) {
                if (loadedVocabVersion != vocabularyVersion) {
                  commandRecognizer?.close()
                  commandRecognizer = buildCommandRecognizer(model, fixedCommands)
                  loadedVocabVersion = vocabularyVersion
                }
                commandRecognizer ?: wakeRecognizer
              } else {
                wakeRecognizer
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
              handler.post {
                if (!running) return@post
                if (decision.command != null) {
                  val command = decision.command
                  listeningUntil = 0L
                  RiffEvents.state(
                    "armed",
                    when (command) {
                      "cancel" -> "Cancelled. Say Riff to retry."
                      "play_query" -> "Playing ${decision.query ?: "song"}."
                      else -> "${command.replaceFirstChar { it.uppercase() }} requested. Say Riff for another command."
                    },
                    inputName,
                  )
                  if (command == "cancel") {
                    RiffChime.playDismiss()
                  } else {
                    RiffEvents.command(command, decision.query)
                    RiffChime.playConfirm()
                  }
                } else if (decision.wake) {
                  listeningUntil = deadline
                  RiffEvents.state("listening", "Listening…", inputName)
                  RiffChime.playWake()
                }
              }
            }
          } finally {
            try { capture?.stop() } catch (_: Exception) { }
            noise?.release()
            capture?.release()
            recorder = null
          }
        }
      } catch (error: Exception) {
        if (running) handler.post { fail(error.message ?: "Voice recognition stopped") }
      } finally {
        commandRecognizer?.close()
        wakeRecognizer?.close()
        model?.close()
      }
    }
  }

  private fun fail(message: String) {
    if (!running && RiffEvents.snapshot["phase"] == "error") return
    RiffEvents.state("error", message)
    stopSelf()
  }

  override fun onDestroy() {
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
    restoreRoute()
    wakeLock?.let { if (it.isHeld) it.release() }
    if (RiffEvents.snapshot["phase"] != "error") RiffEvents.state("off", "Riff is off")
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
