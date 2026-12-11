package expo.modules.resonanceplayer

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.tts.TextToSpeech
import androidx.core.app.NotificationCompat
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Locale

/** Native Media3 ExoPlayer service with hardware EQ, audio focus, lock-screen metadata, and direct Riff voice control. */
class ResonancePlaybackService : MediaSessionService() {
  companion object {
    private const val RIFF_SERVICE_CLASS = "expo.modules.riffvoice.RiffVoiceService"
    private const val ACTION_RIFF_SET_MODE = "expo.modules.riffvoice.SET_MODE"
    private const val IDLE_STANDBY_MS = 15L * 60L * 1000L

    const val EXTRA_AS_FOREGROUND = "asForeground"
    const val ACTION_LOAD_QUEUE = "expo.modules.resonanceplayer.LOAD_QUEUE"
    const val ACTION_PLAY = "expo.modules.resonanceplayer.PLAY"
    const val ACTION_PAUSE = "expo.modules.resonanceplayer.PAUSE"
    const val ACTION_TOGGLE = "expo.modules.resonanceplayer.TOGGLE"
    const val ACTION_SKIP_TO = "expo.modules.resonanceplayer.SKIP_TO"
    const val ACTION_NEXT = "expo.modules.resonanceplayer.NEXT"
    const val ACTION_PREVIOUS = "expo.modules.resonanceplayer.PREVIOUS"
    const val ACTION_SEEK = "expo.modules.resonanceplayer.SEEK"
    const val ACTION_SET_REPEAT = "expo.modules.resonanceplayer.SET_REPEAT"
    const val ACTION_SET_RATE = "expo.modules.resonanceplayer.SET_RATE"
    const val ACTION_SET_VOLUME = "expo.modules.resonanceplayer.SET_VOLUME"
    const val ACTION_SET_DUCKED = "expo.modules.resonanceplayer.SET_DUCKED"
    const val ACTION_SET_EQ = "expo.modules.resonanceplayer.SET_EQ"
    const val ACTION_RIFF_COMMAND = "expo.modules.resonanceplayer.RIFF_COMMAND"
    const val ACTION_RIFF_STATE = "expo.modules.resonanceplayer.RIFF_STATE"
  }

  private val mainHandler = Handler(Looper.getMainLooper())
  private lateinit var player: ExoPlayer
  private var mediaSession: MediaSession? = null
  private val equalizer = ResonanceEqualizer()
  private var fallbackArtworkBytes: ByteArray? = null
  private var nativeTts: TextToSpeech? = null
  private var nativeTtsReady = false
  private var lastPolledPlaying = false
  private var lastBroadcastAt = 0L

  private val progressPoller = object : Runnable {
    override fun run() {
      syncPlaybackState(force = false)
      val interval = if (player.isPlaying) 250L else 1000L
      mainHandler.postDelayed(this, interval)
    }
  }

  private val idleStandbyRunnable = Runnable {
    if (!player.isPlaying) {
      notifyRiffStandby(true)
      stopSelf()
    }
  }

  private fun notifyRiffStandby(standby: Boolean) {
    try {
      val intent = Intent(ACTION_RIFF_SET_MODE)
        .setClassName(packageName, RIFF_SERVICE_CLASS)
        .putExtra("standby", standby)
      startService(intent)
    } catch (_: Exception) {
    }
  }

  override fun onCreate() {
    super.onCreate()

    val audioAttrs = AudioAttributes.Builder()
      .setUsage(C.USAGE_MEDIA)
      .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
      .build()

    player = ExoPlayer.Builder(this)
      .setAudioAttributes(audioAttrs, true)
      .setHandleAudioBecomingNoisy(true)
      .build()

    player.repeatMode = repeatStringToExo(ResonancePlayerBridge.repeatMode)
    player.playbackParameters = PlaybackParameters(ResonancePlayerBridge.playbackRate)
    equalizer.applyPreset(ResonancePlayerBridge.eqPreset)
    applyEffectiveVolume()

    player.addListener(object : Player.Listener {
      override fun onAudioSessionIdChanged(audioSessionId: Int) {
        equalizer.attach(audioSessionId)
      }

      override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
        val idx = player.currentMediaItemIndex
        ResonancePlayerBridge.notifyTrackChanged(idx)
        syncPlaybackState(force = true)
      }

      override fun onPlaybackStateChanged(playbackState: Int) {
        if (playbackState == Player.STATE_ENDED) {
          ResonancePlayerBridge.notifyTrackFinished()
        }
        syncPlaybackState(force = true)
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (isPlaying) {
          mainHandler.removeCallbacks(idleStandbyRunnable)
          notifyRiffStandby(false)
        } else {
          mainHandler.removeCallbacks(idleStandbyRunnable)
          mainHandler.postDelayed(idleStandbyRunnable, IDLE_STANDBY_MS)
        }
        mediaSession?.let { onUpdateNotification(it, isPlaying) }
        syncPlaybackState(force = true)
      }

      override fun onPlayerError(error: PlaybackException) {
        ResonancePlayerBridge.notifyError(error.message ?: "Playback error")
        syncPlaybackState(force = true)
      }
    })

    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(
        this,
        101,
        it,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    val builder = MediaSession.Builder(this, player)
    if (launchIntent != null) {
      builder.setSessionActivity(launchIntent)
    }
    mediaSession = builder.build()
    mediaSession?.let { addSession(it) }

    mainHandler.post(progressPoller)
  }

  override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = mediaSession

  override fun onTaskRemoved(rootIntent: Intent?) {
    mainHandler.removeCallbacks(idleStandbyRunnable)
    player.pause()
    syncPlaybackState(force = true)
    notifyRiffStandby(true)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.getBooleanExtra(EXTRA_AS_FOREGROUND, false) == true) {
      ensureForegroundNotification()
    }
    super.onStartCommand(intent, flags, startId)
    if (intent != null) {
      handleIntent(intent)
    }
    return START_STICKY
  }

  private fun ensureForegroundNotification() {
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) {
      manager.createNotificationChannel(
        NotificationChannel("resonance-playback", "Resonance playback", NotificationManager.IMPORTANCE_LOW),
      )
    }
    val track = ResonancePlayerBridge.snapshot().currentTrack
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 102, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = NotificationCompat.Builder(this, "resonance-playback")
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle(track?.title ?: "Resonance")
      .setContentText(track?.artist ?: "Ready to play")
      .setContentIntent(open)
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(4208, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(4208, notification)
    }
  }

  private fun handleIntent(intent: Intent) {
    when (intent.action) {
      ACTION_LOAD_QUEUE -> {
        val tracks = ResonancePlayerBridge.queue
        val targetIndex = intent.getIntExtra("index", ResonancePlayerBridge.currentIndex)
          .coerceIn(0, maxOf(0, tracks.size - 1))
        val autoPlay = intent.getBooleanExtra("autoPlay", true)
        loadTracksIntoPlayer(tracks, targetIndex, autoPlay)
      }
      ACTION_PLAY -> {
        if (player.mediaItemCount == 0 && ResonancePlayerBridge.queue.isNotEmpty()) {
          loadTracksIntoPlayer(ResonancePlayerBridge.queue, ResonancePlayerBridge.currentIndex, true)
        } else {
          player.play()
        }
        syncPlaybackState(force = true)
      }
      ACTION_PAUSE -> {
        player.pause()
        syncPlaybackState(force = true)
      }
      ACTION_TOGGLE -> {
        if (player.isPlaying) player.pause() else {
          if (player.mediaItemCount == 0 && ResonancePlayerBridge.queue.isNotEmpty()) {
            loadTracksIntoPlayer(ResonancePlayerBridge.queue, ResonancePlayerBridge.currentIndex, true)
          } else {
            player.play()
          }
        }
        syncPlaybackState(force = true)
      }
      ACTION_SKIP_TO -> {
        val idx = intent.getIntExtra("index", 0)
        if (idx in 0 until player.mediaItemCount) {
          player.seekTo(idx, 0L)
          ResonancePlayerBridge.notifyTrackChanged(idx)
          if (intent.getBooleanExtra("autoPlay", true)) {
            player.play()
          }
          syncPlaybackState(force = true)
        }
      }
      ACTION_NEXT -> {
        if (player.hasNextMediaItem()) {
          player.seekToNextMediaItem()
        } else if (player.mediaItemCount > 0) {
          player.seekTo(0, 0L)
        }
        player.play()
        syncPlaybackState(force = true)
      }
      ACTION_PREVIOUS -> {
        val forcePrevious = intent.getBooleanExtra("forcePrevious", false)
        if (!forcePrevious && player.currentPosition > 3000L) {
          player.seekTo(0L)
        } else if (player.hasPreviousMediaItem()) {
          player.seekToPreviousMediaItem()
        } else if (player.mediaItemCount > 0) {
          player.seekTo(player.mediaItemCount - 1, 0L)
        }
        player.play()
        syncPlaybackState(force = true)
      }
      ACTION_SEEK -> {
        val sec = intent.getDoubleExtra("seconds", 0.0).coerceAtLeast(0.0)
        player.seekTo((sec * 1000.0).toLong())
        syncPlaybackState(force = true)
      }
      ACTION_SET_REPEAT -> {
        val mode = intent.getStringExtra("repeatMode") ?: "all"
        ResonancePlayerBridge.updateSettings(repeat = mode)
        player.repeatMode = repeatStringToExo(mode)
      }
      ACTION_SET_RATE -> {
        val rate = intent.getFloatExtra("rate", 1.0f).coerceIn(0.5f, 2.0f)
        ResonancePlayerBridge.updateSettings(rate = rate)
        player.playbackParameters = PlaybackParameters(rate)
      }
      ACTION_SET_VOLUME -> {
        val vol = intent.getFloatExtra("volume", 1.0f).coerceIn(0f, 1f)
        ResonancePlayerBridge.updateSettings(vol = vol)
        applyEffectiveVolume()
      }
      ACTION_SET_DUCKED -> {
        val ducked = intent.getBooleanExtra("ducked", false)
        ResonancePlayerBridge.updateSettings(ducked = ducked)
        applyEffectiveVolume()
      }
      ACTION_SET_EQ -> {
        val preset = intent.getStringExtra("eqPreset") ?: "flat"
        ResonancePlayerBridge.updateSettings(eq = preset)
        equalizer.applyPreset(preset)
      }
      ACTION_RIFF_STATE -> {
        val phase = intent.getStringExtra("phase") ?: "off"
        ResonancePlayerBridge.updateSettings(
          riff = phase,
          ducked = phase == "listening",
        )
        applyEffectiveVolume()
      }
      ACTION_RIFF_COMMAND -> {
        val cmd = intent.getStringExtra("command") ?: return
        val query = intent.getStringExtra("query") ?: ""
        val usingHeadset = intent.getBooleanExtra("usingHeadset", false)
        val voiceFeedback = intent.getBooleanExtra("voiceFeedback", true)
        val fromStandby = intent.getBooleanExtra("fromStandby", false)
        handleNativeRiffCommand(cmd, query, usingHeadset, voiceFeedback, fromStandby)
      }
    }
  }

  private fun handleNativeRiffCommand(
    command: String,
    query: String,
    usingHeadset: Boolean,
    voiceFeedback: Boolean,
    fromStandby: Boolean,
  ) {
    // Allow explicit "Hey Riff" commands from Standby Mode; guard accidental speaker wake only when not from Standby.
    val startsPlayback = command in setOf("next", "previous", "repeat", "resume", "play_query")
    if (!player.isPlaying && !usingHeadset && !fromStandby && startsPlayback) {
      return
    }

    when (command) {
      "next" -> {
        val nextIdx = if (ResonancePlayerBridge.queue.isEmpty()) 0
        else (player.currentMediaItemIndex + 1) % ResonancePlayerBridge.queue.size
        val nextTitle = ResonancePlayerBridge.queue.getOrNull(nextIdx)?.title
        if (player.hasNextMediaItem()) player.seekToNextMediaItem()
        else if (player.mediaItemCount > 0) player.seekTo(0, 0L)
        player.play()
        if (voiceFeedback) speakNative(if (nextTitle != null) "Next, $nextTitle" else "Next track")
      }
      "previous" -> {
        if (player.hasPreviousMediaItem()) player.seekToPreviousMediaItem()
        else if (player.mediaItemCount > 0) player.seekTo(player.mediaItemCount - 1, 0L)
        player.play()
        if (voiceFeedback) speakNative("Previous track")
      }
      "repeat" -> {
        val title = ResonancePlayerBridge.queue.getOrNull(player.currentMediaItemIndex)?.title
        player.seekTo(0L)
        player.play()
        if (voiceFeedback) speakNative(if (title != null) "Repeating $title" else "Repeating song")
      }
      "pause" -> {
        if (player.isPlaying) {
          player.pause()
          if (voiceFeedback) speakNative("Paused")
        }
      }
      "resume" -> {
        if (player.mediaItemCount > 0) {
          player.play()
          if (voiceFeedback) speakNative("Resuming")
        } else {
          val first = ResonancePlayerBridge.libraryTracks.firstOrNull()
          if (first != null) {
            loadTracksIntoPlayer(ResonancePlayerBridge.libraryTracks, 0, true)
            if (voiceFeedback) speakNative("Playing ${first.title}")
          }
        }
      }
      "shuffle" -> {
        val nextShuffle = !ResonancePlayerBridge.shuffle
        ResonancePlayerBridge.updateSettings(isShuffle = nextShuffle)
        player.shuffleModeEnabled = nextShuffle
        if (voiceFeedback) speakNative(if (nextShuffle) "Shuffle on" else "Shuffle off")
      }
      "play_query" -> {
        val match = ResonancePlayerBridge.findBestTrackMatch(query)
        if (match != null) {
          val idx = match.list.indexOfFirst { it.id == match.track.id }.coerceAtLeast(0)
          loadTracksIntoPlayer(match.list, idx, true)
          if (voiceFeedback) {
            speakNative(
              if (match.matchType == "artist") "Playing ${match.track.artist}"
              else "Playing ${match.track.title}",
            )
          }
        } else if (voiceFeedback) {
          speakNative(if (query.isNotBlank()) "Couldn't find $query" else "Couldn't find that song")
        }
      }
    }
    syncPlaybackState(force = true)
  }

  private fun loadTracksIntoPlayer(
    tracks: List<ResonancePlayerBridge.TrackEntry>,
    targetIndex: Int,
    autoPlay: Boolean,
  ) {
    ResonancePlayerBridge.setQueueState(tracks, targetIndex)
    if (tracks.isEmpty()) {
      player.clearMediaItems()
      syncPlaybackState(force = true)
      return
    }
    val items = tracks.map { entry ->
      val artworkBytes = loadArtworkBytes(entry.artworkUri)
      val metaBuilder = MediaMetadata.Builder()
        .setTitle(entry.title)
        .setArtist(entry.artist)
        .setAlbumTitle(entry.album)
        .setArtworkData(artworkBytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
      MediaItem.Builder()
        .setMediaId(entry.id)
        .setUri(entry.uri)
        .setMediaMetadata(metaBuilder.build())
        .build()
    }
    val safeIndex = targetIndex.coerceIn(0, items.size - 1)
    val sameTrack = player.currentMediaItem?.mediaId == tracks.getOrNull(safeIndex)?.id && player.mediaItemCount > 0
    val startPosMs = if (sameTrack && !autoPlay) player.currentPosition.coerceAtLeast(0L) else 0L
    if (!sameTrack || autoPlay) {
      player.setMediaItems(items, safeIndex, startPosMs)
      player.prepare()
    } else {
      val existingPos = player.currentPosition.coerceAtLeast(0L)
      player.setMediaItems(items, safeIndex, existingPos)
      player.prepare()
    }
    applyEffectiveVolume()
    player.playbackParameters = PlaybackParameters(ResonancePlayerBridge.playbackRate)
    player.repeatMode = repeatStringToExo(ResonancePlayerBridge.repeatMode)
    if (autoPlay) {
      player.play()
      mediaSession?.let { onUpdateNotification(it, true) }
    } else {
      player.pause()
    }
    syncPlaybackState(force = true)
  }

  private fun applyEffectiveVolume() {
    val factor = if (ResonancePlayerBridge.voiceDucked) 0.2f else 1.0f
    player.volume = (ResonancePlayerBridge.volume * factor).coerceIn(0f, 1f)
  }

  private fun syncPlaybackState(force: Boolean) {
    val now = SystemClock.elapsedRealtime()
    val playing = player.isPlaying
    if (!force && !playing && !lastPolledPlaying && now - lastBroadcastAt < 900L) {
      return
    }
    lastPolledPlaying = playing
    lastBroadcastAt = now
    val posSec = (player.currentPosition.coerceAtLeast(0L)) / 1000.0
    val rawDur = player.duration
    val durSec = if (rawDur != C.TIME_UNSET && rawDur > 0L) rawDur / 1000.0
    else ResonancePlayerBridge.queue.getOrNull(player.currentMediaItemIndex)?.durationSec ?: 0.0

    ResonancePlayerBridge.updatePlayback(
      playing = playing,
      buffering = player.playbackState == Player.STATE_BUFFERING,
      loaded = player.mediaItemCount > 0 && player.playbackState != Player.STATE_IDLE,
      position = posSec,
      duration = durSec,
      index = player.currentMediaItemIndex.coerceAtLeast(0),
    )
  }

  private fun repeatStringToExo(mode: String): Int = when (mode) {
    "one" -> Player.REPEAT_MODE_ONE
    "all" -> Player.REPEAT_MODE_ALL
    else -> Player.REPEAT_MODE_OFF
  }

  private fun loadArtworkBytes(artworkUri: String?): ByteArray {
    if (!artworkUri.isNullOrBlank()) {
      try {
        val bitmap: Bitmap? = when {
          artworkUri.startsWith("file://") -> {
            val path = Uri.parse(artworkUri).path
            if (path != null && File(path).exists()) decodeScaledBitmap(path) else null
          }
          artworkUri.startsWith("/") -> {
            if (File(artworkUri).exists()) decodeScaledBitmap(artworkUri) else null
          }
          artworkUri.startsWith("content://") -> {
            contentResolver.openInputStream(Uri.parse(artworkUri))?.use { stream ->
              BitmapFactory.decodeStream(stream)
            }
          }
          else -> null
        }
        if (bitmap != null) {
          val out = ByteArrayOutputStream()
          bitmap.compress(Bitmap.CompressFormat.JPEG, 86, out)
          bitmap.recycle()
          return out.toByteArray()
        }
      } catch (_: Exception) {
      }
    }
    return getFallbackArtwork()
  }

  private fun decodeScaledBitmap(path: String): Bitmap? {
    val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, opts)
    var sample = 1
    while (opts.outWidth / sample > 512 || opts.outHeight / sample > 512) {
      sample *= 2
    }
    return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
  }

  private fun getFallbackArtwork(): ByteArray {
    fallbackArtworkBytes?.let { return it }
    val size = 256
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = LinearGradient(
        0f, 0f, size.toFloat(), size.toFloat(),
        Color.parseColor("#1ED760"),
        Color.parseColor("#0A0A0D"),
        Shader.TileMode.CLAMP,
      )
    }
    canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), bgPaint)
    val notePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.WHITE
      textSize = 110f
      textAlign = Paint.Align.CENTER
    }
    canvas.drawText("♫", size / 2f, size / 2f + 38f, notePaint)
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
    bmp.recycle()
    return out.toByteArray().also { fallbackArtworkBytes = it }
  }

  private fun speakNative(text: String) {
    if (nativeTts == null) {
      nativeTts = TextToSpeech(applicationContext) { status ->
        if (status == TextToSpeech.SUCCESS) {
          nativeTtsReady = true
          nativeTts?.language = Locale.US
          nativeTts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "res-native-tts")
        }
      }
    } else if (nativeTtsReady) {
      nativeTts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "res-native-tts")
    }
  }

  override fun onDestroy() {
    mainHandler.removeCallbacks(progressPoller)
    mainHandler.removeCallbacks(idleStandbyRunnable)
    equalizer.release()
    try {
      nativeTts?.stop()
      nativeTts?.shutdown()
    } catch (_: Exception) {
    }
    mediaSession?.run {
      player.release()
      release()
      mediaSession = null
    }
    super.onDestroy()
  }
}
