import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const MARKER = '// resonance-dynamic-island-patch';

const serviceDir = resolve(
  process.cwd(),
  'node_modules/expo-audio/android/src/main/java/expo/modules/audio/service',
);

const metadataPlayerPath = resolve(serviceDir, 'MetadataInjectingPlayer.kt');
const controlsServicePath = resolve(serviceDir, 'AudioControlsService.kt');
const moduleConfigPath = resolve(process.cwd(), 'node_modules/expo-audio/expo-module.config.json');

function patchExpoModuleConfig() {
  if (!existsSync(moduleConfigPath)) {
    console.warn(`[patch-expo-audio] Skipping missing file: ${moduleConfigPath}`);
    return;
  }
  const config = JSON.parse(readFileSync(moduleConfigPath, 'utf8'));
  if (!config.android || !('publication' in config.android)) {
    console.log('[patch-expo-audio] expo-module.config.json already builds from source.');
    return;
  }
  delete config.android.publication;
  writeFileSync(moduleConfigPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  console.log('[patch-expo-audio] Removed android.publication from expo-module.config.json');
}

function replaceOnce(source, target, replacement, label) {
  if (!source.includes(target)) {
    throw new Error(`Unable to locate target block for ${label}`);
  }
  return source.replace(target, replacement);
}

function patchMetadataInjectingPlayer() {
  if (!existsSync(metadataPlayerPath)) {
    console.warn(`[patch-expo-audio] Skipping missing file: ${metadataPlayerPath}`);
    return;
  }
  let src = readFileSync(metadataPlayerPath, 'utf8');
  if (src.includes(MARKER)) {
    console.log('[patch-expo-audio] MetadataInjectingPlayer.kt already patched.');
    return;
  }

  src = replaceOnce(
    src,
    '  private var injectedMetadata: Metadata? = null',
    `  ${MARKER}
  private var injectedMetadata: Metadata? = null
  private var injectedArtworkData: ByteArray? = null`,
    'MetadataInjectingPlayer fields',
  );

  src = replaceOnce(
    src,
    `  override fun getMediaMetadata(): MediaMetadata {
    val metadata = injectedMetadata
    return super.getMediaMetadata()
      .buildUpon()
      .setTitle(metadata?.title)
      .setArtist(metadata?.artist)
      .setAlbumTitle(metadata?.albumTitle)
      .setArtworkUri(metadata?.artworkUrl?.toString()?.toUri())
      .setArtworkData(null, null)
      .build()
  }`,
    `  override fun getMediaMetadata(): MediaMetadata {
    val metadata = injectedMetadata
    val artworkBytes = injectedArtworkData
    val builder = super.getMediaMetadata()
      .buildUpon()
      .setTitle(metadata?.title)
      .setArtist(metadata?.artist)
      .setAlbumTitle(metadata?.albumTitle)
    if (artworkBytes != null) {
      builder
        .setArtworkUri(null)
        .setArtworkData(artworkBytes, MediaMetadata.PICTURE_TYPE_FRONT_COVER)
    } else {
      builder
        .setArtworkUri(metadata?.artworkUrl?.toString()?.toUri())
        .setArtworkData(null, null)
    }
    return builder.build()
  }`,
    'MetadataInjectingPlayer.getMediaMetadata',
  );

  src = replaceOnce(
    src,
    '  fun updateMetadata(metadata: Metadata?) {',
    `  fun updateArtworkData(data: ByteArray?) {
    if (Looper.myLooper() != applicationLooper) {
      handler.post { updateArtworkData(data) }
      return
    }
    injectedArtworkData = data
    val newMetadata = mediaMetadata
    val events = Player.Events(
      FlagSet.Builder()
        .add(Player.EVENT_MEDIA_METADATA_CHANGED)
        .build()
    )
    val currentListeners = synchronized(listeners) {
      listeners.keys.toList()
    }
    currentListeners.forEach {
      it.onMediaMetadataChanged(newMetadata)
    }
    currentListeners.forEach {
      it.onEvents(this, events)
    }
  }

  fun updateMetadata(metadata: Metadata?) {`,
    'MetadataInjectingPlayer.updateArtworkData',
  );

  writeFileSync(metadataPlayerPath, src, 'utf8');
  console.log('[patch-expo-audio] Patched MetadataInjectingPlayer.kt');
}

function patchAudioControlsService() {
  if (!existsSync(controlsServicePath)) {
    console.warn(`[patch-expo-audio] Skipping missing file: ${controlsServicePath}`);
    return;
  }
  let src = readFileSync(controlsServicePath, 'utf8');
  if (src.includes(MARKER)) {
    console.log('[patch-expo-audio] AudioControlsService.kt already patched.');
    return;
  }

  src = replaceOnce(
    src,
    `import android.graphics.Bitmap
import android.graphics.BitmapFactory`,
    `${MARKER}
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Shader`,
    'AudioControlsService graphics imports',
  );

  src = replaceOnce(
    src,
    `import java.lang.ref.WeakReference
import java.net.URL`,
    `import java.io.ByteArrayOutputStream
import java.lang.ref.WeakReference
import java.net.URL
import kotlin.math.abs`,
    'AudioControlsService io imports',
  );

  src = replaceOnce(
    src,
    `    if (currentOptions?.showPreviousTrack == true && playable?.supportsPreviousTrack == true) {
      mediaButtons.add(
        CommandButton.Builder(CommandButton.ICON_PREVIOUS)
          .setDisplayName("Previous Track")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_PREVIOUS_TRACK, Bundle.EMPTY))
          .setSlots(CommandButton.SLOT_BACK)
          .build()
      )
    }`,
    `    if (currentOptions?.showPreviousTrack == true && playable?.supportsPreviousTrack == true) {
      mediaButtons.add(
        CommandButton.Builder(CommandButton.ICON_PREVIOUS)
          .setDisplayName("Previous Track")
          .setEnabled(true)
          .setPlayerCommand(Player.COMMAND_SEEK_TO_PREVIOUS)
          .setSlots(CommandButton.SLOT_BACK)
          .build()
      )
    }`,
    'AudioControlsService SLOT_BACK player command',
  );

  src = replaceOnce(
    src,
    `    if (currentOptions?.showNextTrack == true && playable?.supportsNextTrack == true) {
      mediaButtons.add(
        CommandButton.Builder(CommandButton.ICON_NEXT)
          .setDisplayName("Next Track")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_NEXT_TRACK, Bundle.EMPTY))
          .setSlots(CommandButton.SLOT_FORWARD)
          .build()
      )
    }`,
    `    if (currentOptions?.showNextTrack == true && playable?.supportsNextTrack == true) {
      mediaButtons.add(
        CommandButton.Builder(CommandButton.ICON_NEXT)
          .setDisplayName("Next Track")
          .setEnabled(true)
          .setPlayerCommand(Player.COMMAND_SEEK_TO_NEXT)
          .setSlots(CommandButton.SLOT_FORWARD)
          .build()
      )
    }`,
    'AudioControlsService SLOT_FORWARD player command',
  );

  src = replaceOnce(
    src,
    `      override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands().buildUpon()
        if (isLive) {
          commands.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        }
        return commands.build()
      }`,
    `      override fun seekToNext() {
        if (playable.supportsNextTrack) {
          playable.nextTrack()
        } else {
          super.seekToNext()
        }
      }

      override fun seekToNextMediaItem() {
        if (playable.supportsNextTrack) {
          playable.nextTrack()
        } else {
          super.seekToNextMediaItem()
        }
      }

      override fun seekToPrevious() {
        if (playable.supportsPreviousTrack) {
          if (currentPosition > 3000L) {
            seekTo(0L)
          } else {
            playable.previousTrack()
          }
        } else {
          super.seekToPrevious()
        }
      }

      override fun seekToPreviousMediaItem() {
        if (playable.supportsPreviousTrack) {
          playable.previousTrack()
        } else {
          super.seekToPreviousMediaItem()
        }
      }

      override fun isCommandAvailable(command: Int): Boolean {
        if ((command == Player.COMMAND_SEEK_TO_NEXT || command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM) &&
          playable.supportsNextTrack &&
          options?.showNextTrack == true
        ) {
          return true
        }
        if ((command == Player.COMMAND_SEEK_TO_PREVIOUS || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM) &&
          playable.supportsPreviousTrack &&
          options?.showPreviousTrack == true
        ) {
          return true
        }
        return super.isCommandAvailable(command)
      }

      override fun getAvailableCommands(): Player.Commands {
        val commands = super.getAvailableCommands().buildUpon()
        if (isLive) {
          commands.remove(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
        }
        if (playable.supportsPreviousTrack && options?.showPreviousTrack == true) {
          commands.add(Player.COMMAND_SEEK_TO_PREVIOUS)
          commands.add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
        }
        if (playable.supportsNextTrack && options?.showNextTrack == true) {
          commands.add(Player.COMMAND_SEEK_TO_NEXT)
          commands.add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
        }
        return commands.build()
      }`,
    'AudioControlsService resolveSessionPlayer skip overrides',
  );

  src = replaceOnce(
    src,
    `        addSession(session)
        mediaSession = session
        sessionMetadataPlayer = sessionPlayer

        updateSessionCustomLayout(playable.player.isPlaying)`,
    `        addSession(session)
        mediaSession = session
        sessionMetadataPlayer = sessionPlayer
        currentArtwork?.let { sessionPlayer.updateArtworkData(bitmapToJpegBytes(it)) }

        updateSessionCustomLayout(playable.player.isPlaying)`,
    'AudioControlsService setActivePlayableInternal artwork push',
  );

  src = replaceOnce(
    src,
    `        addSession(session)
        mediaSession = session
        sessionMetadataPlayer = sessionPlayer

        updateSessionCustomLayout(playable.player.isPlaying)
        postOrStartForegroundNotification(startInForeground = false)`,
    `        addSession(session)
        mediaSession = session
        sessionMetadataPlayer = sessionPlayer
        currentArtwork?.let { sessionPlayer.updateArtworkData(bitmapToJpegBytes(it)) }

        updateSessionCustomLayout(playable.player.isPlaying)
        postOrStartForegroundNotification(startInForeground = false)`,
    'AudioControlsService setPlayableOptions artwork push',
  );

  src = replaceOnce(
    src,
    `  private fun updateArtwork(metadata: Metadata?, postUpdate: Boolean = true) {
    val artworkUrl = metadata?.artworkUrl
    if (artworkUrl == null) {
      clearArtwork()
      if (postUpdate) {
        postOrStartForegroundNotification(startInForeground = false)
      }
      return
    }

    loadArtworkFromUrl(artworkUrl) { bitmap ->
      currentArtwork = bitmap
      postOrStartForegroundNotification(startInForeground = false)
    }
  }`,
    `  private fun bitmapToJpegBytes(bitmap: Bitmap): ByteArray {
    val stream = ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.JPEG, 90, stream)
    return stream.toByteArray()
  }

  private fun createFallbackArtwork(metadata: Metadata?): Bitmap {
    val size = 512
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val palettes = arrayOf(
      intArrayOf(Color.parseColor("#1ED760"), Color.parseColor("#0B2E1E")),
      intArrayOf(Color.parseColor("#7B2CBF"), Color.parseColor("#1A0836")),
      intArrayOf(Color.parseColor("#0096C7"), Color.parseColor("#031936")),
      intArrayOf(Color.parseColor("#D90467"), Color.parseColor("#2B061E")),
      intArrayOf(Color.parseColor("#C84B31"), Color.parseColor("#29100B")),
      intArrayOf(Color.parseColor("#4D7EA8"), Color.parseColor("#101D2E"))
    )
    val seed = ((metadata?.title ?: "") + "|" + (metadata?.artist ?: "")).hashCode()
    val palette = palettes[abs(seed) % palettes.size]
    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      shader = LinearGradient(
        0f,
        0f,
        size.toFloat(),
        size.toFloat(),
        palette[0],
        palette[1],
        Shader.TileMode.CLAMP
      )
    }
    canvas.drawRect(0f, 0f, size.toFloat(), size.toFloat(), bgPaint)

    val ringPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.STROKE
      strokeWidth = 5f
      color = Color.argb(55, 255, 255, 255)
    }
    val center = size / 2f
    canvas.drawCircle(center, center, 170f, ringPaint)
    canvas.drawCircle(center, center, 118f, ringPaint)

    val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      style = Paint.Style.FILL
      color = Color.argb(70, 255, 255, 255)
    }
    canvas.drawCircle(center, center, 44f, dotPaint)
    return bitmap
  }

  private fun updateArtwork(metadata: Metadata?, postUpdate: Boolean = true) {
    val artworkUrl = metadata?.artworkUrl
    if (artworkUrl == null) {
      artworkLoadJob?.cancel()
      artworkLoadJob = null
      currentArtworkUrl = null
      val fallback = createFallbackArtwork(metadata)
      currentArtwork = fallback
      sessionMetadataPlayer?.updateArtworkData(bitmapToJpegBytes(fallback))
      if (postUpdate) {
        postOrStartForegroundNotification(startInForeground = false)
      }
      return
    }

    loadArtworkFromUrl(artworkUrl) { bitmap ->
      val resolved = bitmap ?: createFallbackArtwork(metadata)
      currentArtwork = resolved
      sessionMetadataPlayer?.updateArtworkData(bitmapToJpegBytes(resolved))
      postOrStartForegroundNotification(startInForeground = false)
    }
  }`,
    'AudioControlsService updateArtwork & fallback artwork',
  );

  writeFileSync(controlsServicePath, src, 'utf8');
  console.log('[patch-expo-audio] Patched AudioControlsService.kt');
}

patchExpoModuleConfig();
patchMetadataInjectingPlayer();
patchAudioControlsService();
