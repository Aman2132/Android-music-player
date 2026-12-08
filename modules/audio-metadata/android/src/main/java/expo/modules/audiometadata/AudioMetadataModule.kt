package expo.modules.audiometadata

import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.security.MessageDigest

class AudioMetadataModule : Module() {
  private fun readSingle(context: Context, source: String): Map<String, Any?> {
    val uri = Uri.parse(source)
    val result = mutableMapOf<String, Any?>("available" to true)
    try {
      context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { }
        ?: throw IllegalStateException("Cannot open audio")
    } catch (_: Exception) {
      result["available"] = false
      return result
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
      when (retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_VIDEO)?.lowercase()) {
        "yes" -> result["hasVideo"] = true
        "no" -> result["hasVideo"] = false
      }
      fun tag(key: Int) = retriever.extractMetadata(key)?.trim()?.takeIf { it.isNotEmpty() && it != "<unknown>" }
      result["title"] = tag(MediaMetadataRetriever.METADATA_KEY_TITLE)
      result["artist"] = tag(MediaMetadataRetriever.METADATA_KEY_ARTIST)
      result["album"] = tag(MediaMetadataRetriever.METADATA_KEY_ALBUM)
      result["genre"] = tag(MediaMetadataRetriever.METADATA_KEY_GENRE)
      result["duration"] = tag(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()?.div(1000.0)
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

    if (result["hasAudio"] == null || result["hasVideo"] == null) {
      val extractor = MediaExtractor()
      try {
        extractor.setDataSource(context, uri, null)
        var foundAudio = false
        var foundVideo = false
        for (index in 0 until extractor.trackCount) {
          val mime = extractor.getTrackFormat(index).getString(MediaFormat.KEY_MIME) ?: continue
          if (mime.startsWith("audio/")) foundAudio = true
          if (mime.startsWith("video/")) foundVideo = true
        }
        if (result["hasAudio"] == null) result["hasAudio"] = foundAudio
        if (result["hasVideo"] == null) result["hasVideo"] = foundVideo
      } catch (_: Exception) { /* Unknown: callers decide how to handle unclassified containers. */ }
      finally { extractor.release() }
    }
    return result
  }

  override fun definition() = ModuleDefinition {
    Name("AudioMetadata")

    // Query only audio items (media_type = 2) and unclassified files (media_type = 0) with audio MIME/extensions.
    // Excludes all video items (media_type = 3) and pulls MediaStore tags in bulk for instant library loading.
    AsyncFunction("listMediaPage") { afterId: String, requestedLimit: Int ->
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      val limit = requestedLimit.coerceIn(1, 500)
      val after = afterId.toLongOrNull() ?: throw IllegalArgumentException("Invalid scan cursor")
      val collection = MediaStore.Files.getContentUri("external")

      val coreProjection = arrayOf(
        "_id",
        "_display_name",
        "mime_type",
        "media_type",
        "date_modified",
        "_size"
      )
      val richProjectionList = mutableListOf(
        "_id",
        "_display_name",
        "mime_type",
        "media_type",
        "date_modified",
        "_size",
        "title",
        "artist",
        "album",
        "duration",
        "_data",
        "is_ringtone",
        "is_notification",
        "is_alarm"
      )
      if (Build.VERSION.SDK_INT >= 29) {
        richProjectionList.add("relative_path")
      }
      if (Build.VERSION.SDK_INT >= 31) {
        richProjectionList.add("is_recording")
      }

      val selection = """
        _id > ? AND _size > 0 AND (
          media_type = 2 OR (
            media_type = 0 AND (
              mime_type LIKE 'audio/%'
              OR LOWER(_display_name) LIKE '%.mp3'
              OR LOWER(_display_name) LIKE '%.m4a'
              OR LOWER(_display_name) LIKE '%.flac'
              OR LOWER(_display_name) LIKE '%.wav'
              OR LOWER(_display_name) LIKE '%.ogg'
              OR LOWER(_display_name) LIKE '%.opus'
              OR LOWER(_display_name) LIKE '%.aac'
              OR LOWER(_display_name) LIKE '%.wma'
              OR LOWER(_display_name) LIKE '%.mka'
              OR LOWER(_display_name) LIKE '%.alac'
              OR LOWER(_display_name) LIKE '%.aiff'
              OR LOWER(_display_name) LIKE '%.amr'
            )
          )
        )
      """.trimIndent()
      val args = arrayOf(after.toString())

      fun queryWithProjection(projection: Array<String>) = if (Build.VERSION.SDK_INT >= 26) {
        context.contentResolver.query(
          collection,
          projection,
          Bundle().apply {
            putString(ContentResolver.QUERY_ARG_SQL_SELECTION, selection)
            putStringArray(ContentResolver.QUERY_ARG_SQL_SELECTION_ARGS, args)
            putString(ContentResolver.QUERY_ARG_SQL_SORT_ORDER, "_id ASC")
            putInt(ContentResolver.QUERY_ARG_LIMIT, limit)
          },
          null
        )
      } else {
        context.contentResolver.query(collection, projection, selection, args, "_id ASC")
      }

      val cursor = try {
        queryWithProjection(richProjectionList.toTypedArray())
      } catch (_: IllegalArgumentException) {
        queryWithProjection(coreProjection)
      }

      val items = mutableListOf<Map<String, Any?>>()
      (cursor ?: throw IllegalStateException("Android media library is unavailable")).use {
        val idIdx = it.getColumnIndex("_id")
        val nameIdx = it.getColumnIndex("_display_name")
        val mimeIdx = it.getColumnIndex("mime_type")
        val typeIdx = it.getColumnIndex("media_type")
        val modIdx = it.getColumnIndex("date_modified")
        val sizeIdx = it.getColumnIndex("_size")
        val titleIdx = it.getColumnIndex("title")
        val artistIdx = it.getColumnIndex("artist")
        val albumIdx = it.getColumnIndex("album")
        val durationIdx = it.getColumnIndex("duration")
        val dataIdx = it.getColumnIndex("_data")
        val relPathIdx = it.getColumnIndex("relative_path")
        val recordingIdx = it.getColumnIndex("is_recording")
        val ringtoneIdx = it.getColumnIndex("is_ringtone")
        val notifIdx = it.getColumnIndex("is_notification")
        val alarmIdx = it.getColumnIndex("is_alarm")

        fun cleanStr(idx: Int): String? {
          if (idx < 0 || it.isNull(idx)) return null
          return it.getString(idx)?.trim()?.takeIf { s -> s.isNotEmpty() && s != "<unknown>" }
        }

        fun isFlagTrue(idx: Int): Boolean {
          return idx >= 0 && !it.isNull(idx) && it.getInt(idx) == 1
        }

        while (items.size < limit && it.moveToNext()) {
          val id = it.getLong(idIdx)
          val mediaType = if (typeIdx >= 0 && !it.isNull(typeIdx)) it.getInt(typeIdx) else 0
          val kind = if (mediaType == 2) "audio" else "file"
          val base = if (kind == "audio") MediaStore.Audio.Media.EXTERNAL_CONTENT_URI else collection

          val folder = cleanStr(relPathIdx) ?: cleanStr(dataIdx)?.substringBeforeLast('/')
          val durationSec = if (durationIdx >= 0 && !it.isNull(durationIdx)) {
            val ms = it.getLong(durationIdx)
            if (ms > 0) ms / 1000.0 else null
          } else null

          val row = mutableMapOf<String, Any?>(
            "cursor" to id.toString(),
            "uri" to ContentUris.withAppendedId(base, id).toString(),
            "filename" to (if (nameIdx >= 0 && !it.isNull(nameIdx)) it.getString(nameIdx) else null),
            "mimeType" to (if (mimeIdx >= 0 && !it.isNull(mimeIdx)) it.getString(mimeIdx) else null),
            "mediaKind" to kind,
            "modificationTime" to (if (modIdx >= 0 && !it.isNull(modIdx)) it.getLong(modIdx).toDouble() else 0.0),
            "size" to (if (sizeIdx >= 0 && !it.isNull(sizeIdx)) it.getLong(sizeIdx).toDouble() else 0.0)
          )
          cleanStr(titleIdx)?.let { v -> row["title"] = v }
          cleanStr(artistIdx)?.let { v -> row["artist"] = v }
          cleanStr(albumIdx)?.let { v -> row["album"] = v }
          durationSec?.let { v -> row["duration"] = v }
          folder?.let { v -> row["folder"] = v }
          if (isFlagTrue(recordingIdx)) row["isRecording"] = true
          if (isFlagTrue(ringtoneIdx) || isFlagTrue(notifIdx) || isFlagTrue(alarmIdx)) {
            row["isRingtone"] = true
          }
          items.add(row)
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
      readSingle(context, source)
    }

    AsyncFunction("readBatch") { sources: List<String> ->
      val context = appContext.reactContext ?: throw IllegalStateException("No application context")
      val results = mutableMapOf<String, Map<String, Any?>>()
      for (source in sources) {
        results[source] = try {
          readSingle(context, source)
        } catch (_: Exception) {
          mapOf("available" to false)
        }
      }
      results
    }
  }
}
