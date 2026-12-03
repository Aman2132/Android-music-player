package expo.modules.audiometadata

import android.media.MediaMetadataRetriever
import android.media.MediaExtractor
import android.media.MediaFormat
import android.content.ContentResolver
import android.content.ContentUris
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

class AudioMetadataModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AudioMetadata")

    // Files includes audio, video-labelled containers, and accessible unclassified files.
    // Seek pagination avoids dropping rows when files are removed between pages.
    AsyncFunction("listMediaPage") { afterId: String, requestedLimit: Int ->
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      val limit = requestedLimit.coerceIn(1, 100)
      val after = afterId.toLongOrNull() ?: throw IllegalArgumentException("Invalid scan cursor")
      val collection = MediaStore.Files.getContentUri("external")
      val projection = arrayOf("_id", "_display_name", "mime_type", "media_type", "date_modified", "_size")
      val selection = "_id > ? AND media_type IN (0, 2, 3) AND (_size > 0 OR media_type IN (2, 3))"
      val args = arrayOf(after.toString())
      val cursor = if (Build.VERSION.SDK_INT >= 26) {
        context.contentResolver.query(collection, projection, Bundle().apply {
          putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
          putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, args)
          putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, "_id ASC")
          putInt(ContentResolver.QUERY_ARG_LIMIT, limit)
        }, null)
      } else context.contentResolver.query(collection, projection, selection, args, "_id ASC")
      val items = mutableListOf<Map<String, Any?>>()
      (cursor ?: throw IllegalStateException("Android media library is unavailable")).use {
        while (items.size < limit && it.moveToNext()) {
          val id = it.getLong(0)
          val kind = when (it.getInt(3)) { 2 -> "audio"; 3 -> "video"; else -> "file" }
          val base = when (kind) {
            "audio" -> MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
            "video" -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI
            else -> collection
          }
          items.add(mapOf("cursor" to id.toString(), "uri" to ContentUris.withAppendedId(base, id).toString(),
            "filename" to it.getString(1), "mimeType" to it.getString(2), "mediaKind" to kind,
            "modificationTime" to it.getLong(4).toDouble(), "size" to it.getLong(5).toDouble()))
        }
      }
      items
    }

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
        when (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)?.lowercase()) {
          "yes" -> result["hasAudio"] = true
          "no" -> result["hasAudio"] = false
        }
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
      // Do not infer audio from a MIME type or extension. WebM can be indexed as video.
      if (result["hasAudio"] == null) {
        val extractor = MediaExtractor()
        try {
          extractor.setDataSource(context, uri, null)
          result["hasAudio"] = (0 until extractor.trackCount).any { index ->
            extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true
          }
        } catch (_: Exception) { /* Unknown: callers may retain known audio, but not assume a silent video is music. */ }
        finally { extractor.release() }
      }
      result
    }
  }
}
