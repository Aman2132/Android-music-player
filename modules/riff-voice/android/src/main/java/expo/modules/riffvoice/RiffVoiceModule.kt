package expo.modules.riffvoice

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.LifecycleState
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class RiffVoiceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RiffVoice")
    Events("onRiffEvent")
    OnCreate { RiffEvents.listener = { sendEvent("onRiffEvent", it) } }
    OnDestroy {
      // Do NOT stop RiffVoiceService here so Riff keeps listening if the UI is swiped away.
      RiffModel.cancelled.set(true)
      RiffEvents.listener = null
    }
    AsyncFunction("getStatus") {
      RiffEvents.snapshot + ("modelReady" to RiffModel.ready(requireNotNull(appContext.reactContext)))
    }
    AsyncFunction("prepareModel") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_RIFF", "No application context", null)
        return@AsyncFunction
      }
      Thread({
        try {
          RiffModel.prepare(context)
          promise.resolve()
        } catch (error: Exception) {
          RiffEvents.state("off", error.message ?: "Could not prepare speech model")
          promise.reject("ERR_RIFF", error.message ?: "Could not prepare speech model", error)
        }
      }, "RiffModelDownload").start()
    }
    // Cancellation must not queue behind the blocking download.
    Function("cancelDownload") { RiffModel.cancelled.set(true) }
    Function("setVocabulary") { words: List<String> -> RiffVoiceService.updateVocabulary(words) }
    Function("setWakeWord") { word: String -> RiffVoiceService.updateWakeWord(word) }
    Function("setVoiceFeedback") { enabled: Boolean -> RiffVoiceService.updateVoiceFeedback(enabled) }
    Function("setStandbyMode") { standby: Boolean ->
      val context = appContext.reactContext
      RiffVoiceService.updateStandbyMode(standby, context)
    }
    Function("speak") { text: String -> appContext.reactContext?.let { RiffSpeaker.speak(it, text) } }
    AsyncFunction("captureWakeWord") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("ERR_RIFF", "No application context", null)
        return@AsyncFunction
      }
      if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        promise.reject("ERR_RIFF", "Microphone permission is required", null)
        return@AsyncFunction
      }
      if (!RiffModel.ready(context)) {
        promise.reject("ERR_RIFF", "Download the offline voice model first", null)
        return@AsyncFunction
      }
      Thread({
        try {
          val word = RiffVoiceService.captureSpokenWakeWord(context)
          promise.resolve(word)
        } catch (error: Exception) {
          promise.reject("ERR_RIFF", error.message ?: "Could not hear a wake word", error)
        }
      }, "RiffCaptureWakeWord").start()
    }
    AsyncFunction("start") { headset: Boolean, wakeWord: String?, voiceFeedback: Boolean? ->
      val context = requireNotNull(appContext.reactContext)
      check((context as? ReactContext)?.lifecycleState == LifecycleState.RESUMED) { "Open Resonance to enable Riff" }
      check(ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { "Microphone permission is required" }
      check(RiffModel.ready(context)) { "Download the offline speech model first" }
      val resolvedWake = CommandGate.normalizeWakeWord(wakeWord)
      RiffVoiceService.updateWakeWord(resolvedWake)
      if (voiceFeedback != null) RiffVoiceService.updateVoiceFeedback(voiceFeedback)
      val intent = Intent(context, RiffVoiceService::class.java)
        .putExtra("headset", headset)
        .putExtra("wakeWord", resolvedWake)
        .putExtra("voiceFeedback", voiceFeedback ?: true)
      ContextCompat.startForegroundService(context, intent)
    }.runOnQueue(Queues.MAIN)
    AsyncFunction("stop") {
      val context = requireNotNull(appContext.reactContext)
      context.stopService(Intent(context, RiffVoiceService::class.java))
      RiffEvents.state("off", "Riff is off")
    }.runOnQueue(Queues.MAIN)
  }
}
