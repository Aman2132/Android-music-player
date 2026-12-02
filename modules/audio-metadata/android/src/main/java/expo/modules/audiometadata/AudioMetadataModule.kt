package expo.modules.audiometadata

import android.media.MediaMetadataRetriever
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

class AudioMetadataModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AudioMetadata")

    AsyncFunction("isAvailable") { source: String ->
      val context = appContext.reactContext ?: return@AsyncFunction false
      try {
        context.contentResolver.openAssetFileDescriptor(Uri.parse(source), "r")?.use { true } ?: false
      } catch (_: Exception) { false }
    }

    AsyncFunction("read") { source: String ->
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      val uri = Uri.parse(source)
      val result = mutableMapOf<String, Any?>("available" to true)
      try {
        context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { }
          ?: throw IllegalStateException("Cannot open audio")
      } catch (_: Exception) {
        result["available"] = false
        return@AsyncFunction result
      }

      if (uri.scheme == "content") {
        try {
          context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) {
              fun string(column: String): String? {
                val index = cursor.getColumnIndex(column)
                return if (index >= 0 && !cursor.isNull(index)) cursor.getString(index) else null
              }
              result["folder"] = string("relative_path")
                ?: string("_data")?.substringBeforeLast('/')
              result["isRecording"] = string("is_recording") == "1"
              result["isRingtone"] = listOf("is_ringtone", "is_notification", "is_alarm")
                .any { string(it) == "1" }
            }
          }
        } catch (_: Exception) { /* Some document providers do not expose media columns. */ }
      } else {
        result["folder"] = uri.path?.substringBeforeLast('/')
      }

      val retriever = MediaMetadataRetriever()
      try {
        retriever.setDataSource(context, uri)
        fun tag(key: Int) = retriever.extractMetadata(key)?.trim()?.takeIf { it.isNotEmpty() && it != "<unknown>" }
        result["title"] = tag(MediaMetadataRetriever.METADATA_KEY_TITLE)
        result["artist"] = tag(MediaMetadataRetriever.METADATA_KEY_ARTIST)
        result["album"] = tag(MediaMetadataRetriever.METADATA_KEY_ALBUM)
        result["genre"] = tag(MediaMetadataRetriever.METADATA_KEY_GENRE)
        result["duration"] = tag(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()?.div(1000)
        retriever.embeddedPicture?.let { bytes ->
          val digest = MessageDigest.getInstance("SHA-256").digest(bytes)
            .joinToString("") { "%02x".format(it) }
          val directory = File(context.filesDir, "audio-artwork").apply { mkdirs() }
          val artwork = File(directory, "$digest.img")
          if (!artwork.exists()) artwork.writeBytes(bytes)
          result["artwork"] = Uri.fromFile(artwork).toString()
        }
      } catch (_: Exception) { /* Missing or unsupported tags should not hide playable audio. */ }
      finally { retriever.release() }
      result
    }
  }
}
