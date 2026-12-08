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
import android.media.ToneGenerator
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

/** Explicitly enabled microphone foreground service. Never restarts after process death. */
class RiffVoiceService : Service() {
  companion object {
    private val recognitionLock = Any()
  }

  private val handler = Handler(Looper.getMainLooper())
  private lateinit var audio: AudioManager
  @Volatile private var running = false
  @Volatile private var recorder: AudioRecord? = null
  @Volatile private var activeDeviceId: Int? = null
  private var worker: Thread? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var tone: ToneGenerator? = null
  private var previousMode = AudioManager.MODE_NORMAL
  private var routeChanged = false
  private var previousCommunicationDevice: AudioDeviceInfo? = null
  private var inputName = "Microphone"
  private var headsetRequired = true
  private var startedAt = 0L
  private var listeningUntil = 0L
  private val timeout = object : Runnable {
    override fun run() {
      if (!running) return
      if (listeningUntil != 0L && SystemClock.elapsedRealtime() >= listeningUntil) {
        listeningUntil = 0L
        cue(ToneGenerator.TONE_PROP_NACK)
        RiffEvents.state("armed", "No command heard. Say Riff to retry.", inputName)
      }
      handler.postDelayed(this, 200)
    }
  }
  private val devices = object : AudioDeviceCallback() {
    override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>) {
      if (!running || !headsetRequired) return
      val targetId = activeDeviceId
      val disconnected = if (targetId != null) {
        removedDevices.any { it.id == targetId }
      } else {
        removedDevices.any { isHeadset(it) } &&
          audio.getDevices(AudioManager.GET_DEVICES_INPUTS).none { isHeadset(it) }
      }
      if (disconnected) {
        fail("Headset disconnected. Riff stopped; reconnect and enable it again.")
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    audio = getSystemService(AudioManager::class.java)
    audio.registerAudioDeviceCallback(devices, handler)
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
      headsetRequired = intent?.getBooleanExtra("headset", true) ?: true
      activeDeviceId = null
      running = true
      startedAt = SystemClock.elapsedRealtime()
      RiffEvents.state("starting", "Starting offline microphone…")
      configureRoute()
      wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:Riff").apply { acquire() }
      tone = ToneGenerator(AudioManager.STREAM_MUSIC, 50)
      handler.post(timeout)
      worker = Thread({ recognize() }, "RiffRecognition").apply { start() }
    } catch (error: Exception) { fail(error.message ?: "Could not start Riff") }
    return START_NOT_STICKY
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
  private fun configureRoute() {
    previousMode = audio.mode
    check(previousMode == AudioManager.MODE_NORMAL) { "Finish the phone or voice call before enabling Riff" }
    if (!headsetRequired) return
    if (Build.VERSION.SDK_INT >= 31) {
      val hasBluetooth = ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
      val device = audio.availableCommunicationDevices.firstOrNull { isWiredHeadset(it) || (hasBluetooth && isBluetoothHeadset(it)) }
      if (device == null) {
        if (!hasBluetooth) {
          throw IllegalStateException("No wired headset found. Connect a wired headset, allow Nearby devices for Bluetooth headsets, or turn off Use headset microphone.")
        }
        throw IllegalStateException("No headset microphone found. Connect a headset, or turn off Use headset microphone to test with your phone.")
      }
      activeDeviceId = device.id
      previousCommunicationDevice = audio.communicationDevice
      routeChanged = true
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      check(audio.setCommunicationDevice(device)) { "Android could not activate the headset microphone" }
    } else {
      val available = audio.getDevices(AudioManager.GET_DEVICES_INPUTS).any { isHeadset(it) }
      check(available || audio.isBluetoothA2dpOn) { "Connect a headset microphone before enabling Riff" }
      routeChanged = true
      audio.mode = AudioManager.MODE_IN_COMMUNICATION
      if (audio.isBluetoothA2dpOn) {
        audio.startBluetoothSco()
        audio.isBluetoothScoOn = true
      }
    }
  }

  private fun recognize() {
    synchronized(recognitionLock) {
      if (!running) return
      var model: Model? = null
      var recognizer: Recognizer? = null
      var capture: AudioRecord? = null
      var noise: NoiseSuppressor? = null
      try {
        model = Model(RiffModel.directory(this).absolutePath)
        if (!running) return
        val grammar = mutableListOf("riff", "hey riff", "[unk]", "cancel")
        val commands = listOf("next", "play next", "next song", "next track", "skip", "previous", "play previous", "previous song", "previous track", "go back")
        grammar.addAll(commands)
        grammar.addAll(commands.map { "riff $it" })
        grammar.addAll(commands.map { "hey riff $it" })
        recognizer = Recognizer(model, 16000f, JSONArray(grammar).toString()).apply { setWords(true) }
        val size = AudioRecord.getMinBufferSize(16000, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        check(size > 0) { "Microphone does not support 16 kHz recording" }
        capture = AudioRecord.Builder()
          .setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION)
          .setAudioFormat(AudioFormat.Builder().setSampleRate(16000).setChannelMask(AudioFormat.CHANNEL_IN_MONO).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
          .setBufferSizeInBytes(maxOf(size * 2, 6400)).build()
        check(capture.state == AudioRecord.STATE_INITIALIZED) { "Microphone unavailable; another app may be using it" }
        val preferred = audio.getDevices(AudioManager.GET_DEVICES_INPUTS).firstOrNull {
          if (headsetRequired) isHeadset(it) else it.type == AudioDeviceInfo.TYPE_BUILTIN_MIC
        }
        if (preferred != null) check(capture.setPreferredDevice(preferred)) { "Could not select the microphone" }
        // Effects depend on the phone/headset; an unavailable effect must not prevent capture.
        try {
          if (NoiseSuppressor.isAvailable()) noise = NoiseSuppressor.create(capture.audioSessionId)?.apply { enabled = true }
        } catch (_: Exception) { }
        recorder = capture
        if (!running) return
        capture.startRecording()
        check(capture.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "Microphone could not start" }
        val gate = CommandGate()
        val buffer = ShortArray(3200)
        var routeVerified = false
        while (running) {
          val count = capture.read(buffer, 0, buffer.size)
          if (!running) break
          check(count >= 0) { "Microphone stopped or became unavailable" }
          if (count == 0) continue
          val now = SystemClock.elapsedRealtime()
          // Bluetooth SCO establishment is asynchronous; allow a short routing grace period.
          if (!routeVerified && now - startedAt >= 3000) {
            val routed = capture.routedDevice
            check(routed != null && (!headsetRequired || isHeadset(routed))) { "Headset microphone did not connect. Riff stopped; try reconnecting it." }
            check(headsetRequired || routed.type == AudioDeviceInfo.TYPE_BUILTIN_MIC) { "Phone microphone could not be selected" }
            activeDeviceId = routed.id
            val label = routed.productName?.toString()?.takeIf { it.isNotBlank() } ?: "Headset"
            inputName = if (headsetRequired) "Headset microphone: $label" else "Phone microphone"
            routeVerified = true
            handler.post { if (running) RiffEvents.state("armed", "Say Riff, wait for the tone, then next or previous.", inputName) }
          }
          if (Build.VERSION.SDK_INT >= 29 && capture.activeRecordingConfiguration?.isClientSilenced == true) {
            error("Android silenced the microphone, possibly for a call. Enable Riff again when it is available.")
          }
          gate.expire(now)
          val final = recognizer.acceptWaveForm(buffer, count)
          if (!final || !routeVerified) continue
          val json = JSONObject(recognizer.result)
          val results = json.optJSONArray("result") ?: continue
          val words = (0 until results.length()).map {
            val word = results.getJSONObject(it)
            CommandGate.Word(word.optString("word"), word.optDouble("conf", 0.0))
          }
          val decision = gate.accept(words, now)
          val deadline = gate.deadline
          handler.post {
            if (!running) return@post
            if (decision.command != null) {
              val command = decision.command
              listeningUntil = 0L
              RiffEvents.state(
                "armed",
                if (command == "cancel") "Cancelled. Say Riff to retry."
                else "${command.replaceFirstChar { it.uppercase() }} requested. Say Riff for another command.",
                inputName,
              )
              if (command != "cancel") RiffEvents.command(command)
              cue(if (command == "cancel") ToneGenerator.TONE_PROP_NACK else ToneGenerator.TONE_PROP_ACK)
            } else if (decision.wake) {
              listeningUntil = deadline
              RiffEvents.state("listening", "Listening: say next or previous", inputName)
              cue(ToneGenerator.TONE_PROP_BEEP)
            }
          }
        }
      } catch (error: Exception) {
        if (running) handler.post { fail(error.message ?: "Voice recognition stopped") }
      } finally {
        try { capture?.stop() } catch (_: Exception) { }
        noise?.release()
        capture?.release()
        recorder = null
        recognizer?.close()
        model?.close()
      }
    }
  }

  private fun cue(kind: Int) { try { tone?.startTone(kind, 100) } catch (_: Exception) { } }

  private fun fail(message: String) {
    if (!running && RiffEvents.snapshot["phase"] == "error") return
    RiffEvents.state("error", message)
    stopSelf()
  }

  @Suppress("DEPRECATION")
  override fun onDestroy() {
    running = false
    activeDeviceId = null
    handler.removeCallbacksAndMessages(null)
    audio.unregisterAudioDeviceCallback(devices)
    try { recorder?.stop() } catch (_: Exception) { }
    worker?.let { thread ->
      thread.interrupt()
      try { thread.join(1500) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
    }
    worker = null
    tone?.release()
    tone = null
    if (routeChanged) {
      if (Build.VERSION.SDK_INT >= 31) {
        try {
          if (previousCommunicationDevice != null) audio.setCommunicationDevice(previousCommunicationDevice!!) else audio.clearCommunicationDevice()
        } catch (_: Exception) { }
      } else {
        audio.stopBluetoothSco()
        audio.isBluetoothScoOn = false
      }
      if (audio.mode == AudioManager.MODE_IN_COMMUNICATION) audio.mode = previousMode
    }
    wakeLock?.let { if (it.isHeld) it.release() }
    if (RiffEvents.snapshot["phase"] != "error") RiffEvents.state("off", "Riff is off")
    stopForeground(STOP_FOREGROUND_REMOVE)
    super.onDestroy()
  }
}
