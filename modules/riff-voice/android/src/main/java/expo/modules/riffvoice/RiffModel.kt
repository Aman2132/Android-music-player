package expo.modules.riffvoice

import android.content.Context
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream
import javax.net.ssl.HttpsURLConnection

internal object RiffModel {
  private const val NAME = "vosk-model-small-en-us-0.15"
  private const val MODEL_URL = "https://alphacephei.com/vosk/models/$NAME.zip"
  // Official model archive, pinned rather than trusting an arbitrary downloaded ZIP.
  private const val SHA256 = "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"
  val cancelled = AtomicBoolean(false)
  private val downloading = AtomicBoolean(false)
  fun directory(context: Context) = File(context.noBackupFilesDir, "riff/$NAME")
  fun ready(context: Context) = File(directory(context), ".ready").isFile

  private fun openHttps(initialUrl: String): HttpsURLConnection {
    var current = URL(initialUrl)
    for (hop in 0 until 5) {
      check(current.protocol == "https") { "Model download requires HTTPS" }
      val connection = current.openConnection() as HttpsURLConnection
      connection.connectTimeout = 20000
      connection.readTimeout = 20000
      connection.instanceFollowRedirects = false
      val code = connection.responseCode
      if (code in listOf(301, 302, 303, 307, 308)) {
        val location = connection.getHeaderField("Location")
        connection.disconnect()
        check(!location.isNullOrBlank()) { "Model download failed ($code)" }
        current = URL(current, location)
        continue
      }
      return connection
    }
    throw IllegalStateException("Too many redirects while downloading speech model")
  }

  fun prepare(context: Context) {
    if (ready(context)) return
    check(downloading.compareAndSet(false, true)) { "A speech-model download is already running" }
    cancelled.set(false)
    val root = File(context.noBackupFilesDir, "riff").apply { mkdirs() }
    val archive = File(root, "model.zip.part")
    val staging = File(root, "extracting")
    try {
      RiffEvents.state("downloading", "Downloading offline English model (40 MB)…")
      val connection = openHttps(MODEL_URL)
      try {
        check(connection.responseCode == 200) { "Model download failed (${connection.responseCode})" }
        val digest = MessageDigest.getInstance("SHA-256")
        var total = 0L
        var lastPercent = -1
        connection.inputStream.use { input -> archive.outputStream().use { output ->
          val buffer = ByteArray(65536)
          while (true) {
            check(!cancelled.get()) { "Download cancelled" }
            val count = input.read(buffer)
            if (count < 0) break
            total += count
            check(total <= 75L * 1024 * 1024) { "Model archive is larger than expected" }
            digest.update(buffer, 0, count)
            output.write(buffer, 0, count)
            val percent = (total * 100 / connection.contentLengthLong.coerceAtLeast(1)).toInt().coerceAtMost(100)
            if (percent / 5 != lastPercent / 5) {
              lastPercent = percent
              RiffEvents.state("downloading", "Downloading offline English model: $percent%")
            }
          }
        } }
        check(digest.digest().joinToString("") { "%02x".format(it) } == SHA256) { "Speech-model verification failed. Please retry." }
      } finally { connection.disconnect() }

      RiffEvents.state("downloading", "Preparing offline English model…")
      staging.deleteRecursively()
      staging.mkdirs()
      var expanded = 0L
      ZipInputStream(archive.inputStream().buffered()).use { zip ->
        while (true) {
          check(!cancelled.get()) { "Download cancelled" }
          val entry = zip.nextEntry ?: break
          val target = File(staging, entry.name)
          check(target.canonicalPath.startsWith(staging.canonicalPath + File.separator)) { "Invalid model archive path" }
          if (entry.isDirectory) target.mkdirs() else {
            target.parentFile?.mkdirs()
            target.outputStream().use { output ->
              val buffer = ByteArray(65536)
              while (true) {
                check(!cancelled.get()) { "Download cancelled" }
                val count = zip.read(buffer)
                if (count < 0) break
                expanded += count
                check(expanded <= 150L * 1024 * 1024) { "Expanded model is larger than expected" }
                output.write(buffer, 0, count)
              }
            }
          }
          zip.closeEntry()
        }
      }
      val unpacked = File(staging, NAME)
      check(File(unpacked, "am/final.mdl").isFile && File(unpacked, "conf/model.conf").isFile) { "Speech model is incomplete" }
      val destination = directory(context)
      destination.deleteRecursively()
      check(unpacked.renameTo(destination)) { "Could not install speech model" }
      File(destination, ".ready").writeText(SHA256)
      RiffEvents.state("off", "Offline model ready. Enable Riff before your ride.")
    } finally {
      archive.delete()
      staging.deleteRecursively()
      downloading.set(false)
    }
  }
}
