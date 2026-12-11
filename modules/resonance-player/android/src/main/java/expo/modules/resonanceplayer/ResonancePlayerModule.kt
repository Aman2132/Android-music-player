package expo.modules.resonanceplayer

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Expo module exposing native Media3 playback, hardware EQ, library search index, and floating Dynamic Island. */
class ResonancePlayerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ResonancePlayer")
    Events("onPlaybackState", "onTrackChanged", "onTrackFinished", "onError")

    OnCreate {
      ResonancePlayerBridge.onPlaybackState = { state -> sendEvent("onPlaybackState", state) }
      ResonancePlayerBridge.onTrackChanged = { index, trackId ->
        sendEvent("onTrackChanged", mapOf("currentIndex" to index, "trackId" to trackId))
      }
      ResonancePlayerBridge.onTrackFinished = { sendEvent("onTrackFinished", emptyMap()) }
      ResonancePlayerBridge.onError = { message -> sendEvent("onError", mapOf("message" to message)) }
    }

    OnDestroy {
      ResonancePlayerBridge.onPlaybackState = null
      ResonancePlayerBridge.onTrackChanged = null
      ResonancePlayerBridge.onTrackFinished = null
      ResonancePlayerBridge.onError = null
    }

    AsyncFunction("getState") {
      ResonancePlayerBridge.stateMap()
    }

    Function("syncLibrary") { rawTracks: List<Map<String, Any?>> ->
      ResonancePlayerBridge.setLibrary(parseTracks(rawTracks))
    }

    Function("loadQueue") { rawTracks: List<Map<String, Any?>>, targetIndex: Int, autoPlay: Boolean ->
      val context = appContext.reactContext ?: return@Function
      val tracks = parseTracks(rawTracks)
      ResonancePlayerBridge.setQueueState(tracks, targetIndex)
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_LOAD_QUEUE)
        .putExtra("index", targetIndex)
        .putExtra("autoPlay", autoPlay)
      dispatchToService(context, intent)
    }

    Function("play") {
      sendAction(ResonancePlaybackService.ACTION_PLAY)
    }

    Function("pause") {
      sendAction(ResonancePlaybackService.ACTION_PAUSE)
    }

    Function("skipTo") { index: Int, autoPlay: Boolean ->
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SKIP_TO)
        .putExtra("index", index)
        .putExtra("autoPlay", autoPlay)
      dispatchToService(context, intent)
    }

    Function("next") {
      sendAction(ResonancePlaybackService.ACTION_NEXT)
    }

    Function("previous") { forcePrevious: Boolean ->
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_PREVIOUS)
        .putExtra("forcePrevious", forcePrevious)
      dispatchToService(context, intent)
    }

    Function("seekTo") { seconds: Double ->
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SEEK)
        .putExtra("seconds", seconds)
      dispatchToService(context, intent)
    }

    Function("setRepeatMode") { mode: String ->
      ResonancePlayerBridge.updateSettings(repeat = mode)
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SET_REPEAT)
        .putExtra("repeatMode", mode)
      dispatchToService(context, intent)
    }

    Function("setPlaybackRate") { rate: Double ->
      ResonancePlayerBridge.updateSettings(rate = rate.toFloat())
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SET_RATE)
        .putExtra("rate", rate.toFloat())
      dispatchToService(context, intent)
    }

    Function("setVolume") { volume: Double ->
      ResonancePlayerBridge.updateSettings(vol = volume.toFloat())
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SET_VOLUME)
        .putExtra("volume", volume.toFloat())
      dispatchToService(context, intent)
    }

    Function("setVoiceDucked") { ducked: Boolean ->
      ResonancePlayerBridge.updateSettings(ducked = ducked)
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SET_DUCKED)
        .putExtra("ducked", ducked)
      dispatchToService(context, intent)
    }

    Function("setEqPreset") { eqPreset: String ->
      ResonancePlayerBridge.updateSettings(eq = eqPreset)
      val context = appContext.reactContext ?: return@Function
      val intent = Intent(context, ResonancePlaybackService::class.java)
        .setAction(ResonancePlaybackService.ACTION_SET_EQ)
        .putExtra("eqPreset", eqPreset)
      dispatchToService(context, intent)
    }
  }

  private fun sendAction(action: String) {
    val context = appContext.reactContext ?: return
    val intent = Intent(context, ResonancePlaybackService::class.java).setAction(action)
    dispatchToService(context, intent)
  }

  private fun dispatchToService(context: Context, intent: Intent) {
    try {
      context.startService(intent)
    } catch (_: IllegalStateException) {
      intent.putExtra(ResonancePlaybackService.EXTRA_AS_FOREGROUND, true)
      ContextCompat.startForegroundService(context, intent)
    }
  }

  private fun parseTracks(rawTracks: List<Map<String, Any?>>): List<ResonancePlayerBridge.TrackEntry> =
    rawTracks.mapNotNull { map ->
      val id = map["id"] as? String ?: return@mapNotNull null
      val uri = map["uri"] as? String ?: return@mapNotNull null
      ResonancePlayerBridge.TrackEntry(
        id = id,
        title = (map["title"] as? String) ?: "Unknown Track",
        artist = (map["artist"] as? String) ?: "Unknown Artist",
        album = (map["album"] as? String) ?: "",
        uri = uri,
        artworkUri = map["artworkUri"] as? String,
        durationSec = (map["duration"] as? Number)?.toDouble() ?: 0.0,
      )
    }
}
