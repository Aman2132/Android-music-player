package expo.modules.resonanceplayer

/** In-process thread-safe state & fuzzy search bridge shared between ExoPlayer, Riff, Dynamic Island, and Expo JS. */
internal object ResonancePlayerBridge {
  data class TrackEntry(
    val id: String,
    val title: String,
    val artist: String,
    val album: String,
    val uri: String,
    val artworkUri: String?,
    val durationSec: Double,
  )

  data class SearchMatch(
    val track: TrackEntry,
    val list: List<TrackEntry>,
    val matchType: String,
  )

  data class Snapshot(
    val currentTrack: TrackEntry?,
    val queue: List<TrackEntry>,
    val currentIndex: Int,
    val isPlaying: Boolean,
    val isBuffering: Boolean,
    val isLoaded: Boolean,
    val positionSec: Double,
    val durationSec: Double,
    val repeatMode: String,
    val shuffle: Boolean,
    val volume: Float,
    val voiceDucked: Boolean,
    val playbackRate: Float,
    val eqPreset: String,
    val riffPhase: String,
  )

  private val lock = Any()

  @Volatile var queue: List<TrackEntry> = emptyList()
    private set
  @Volatile var libraryTracks: List<TrackEntry> = emptyList()
    private set
  @Volatile var currentIndex: Int = 0
    private set
  @Volatile var isPlaying: Boolean = false
    private set
  @Volatile var isBuffering: Boolean = false
    private set
  @Volatile var isLoaded: Boolean = false
    private set
  @Volatile var positionSec: Double = 0.0
    private set
  @Volatile var durationSec: Double = 0.0
    private set
  @Volatile var repeatMode: String = "all"
    private set
  @Volatile var shuffle: Boolean = false
    private set
  @Volatile var volume: Float = 1.0f
    private set
  @Volatile var voiceDucked: Boolean = false
    private set
  @Volatile var playbackRate: Float = 1.0f
    private set
  @Volatile var eqPreset: String = "flat"
    private set
  @Volatile var riffPhase: String = "off"
    private set

  @Volatile var onPlaybackState: ((Map<String, Any?>) -> Unit)? = null
  @Volatile var onTrackChanged: ((Int, String?) -> Unit)? = null
  @Volatile var onTrackFinished: (() -> Unit)? = null
  @Volatile var onError: ((String) -> Unit)? = null

  fun hasJsListener(): Boolean = onPlaybackState != null

  fun snapshot(): Snapshot = synchronized(lock) {
    val active = queue.getOrNull(currentIndex)
    Snapshot(
      currentTrack = active,
      queue = queue,
      currentIndex = currentIndex,
      isPlaying = isPlaying,
      isBuffering = isBuffering,
      isLoaded = isLoaded,
      positionSec = positionSec,
      durationSec = durationSec,
      repeatMode = repeatMode,
      shuffle = shuffle,
      volume = volume,
      voiceDucked = voiceDucked,
      playbackRate = playbackRate,
      eqPreset = eqPreset,
      riffPhase = riffPhase,
    )
  }

  fun stateMap(): Map<String, Any?> {
    val s = snapshot()
    return mapOf(
      "currentIndex" to s.currentIndex,
      "trackId" to s.currentTrack?.id,
      "isPlaying" to s.isPlaying,
      "isBuffering" to s.isBuffering,
      "isLoaded" to s.isLoaded,
      "currentTime" to s.positionSec,
      "duration" to s.durationSec,
      "repeatMode" to s.repeatMode,
      "shuffle" to s.shuffle,
      "volume" to s.volume.toDouble(),
      "playbackRate" to s.playbackRate.toDouble(),
      "eqPreset" to s.eqPreset,
      "riffPhase" to s.riffPhase,
    )
  }

  fun setLibrary(tracks: List<TrackEntry>) {
    synchronized(lock) {
      libraryTracks = tracks
    }
  }

  fun setQueueState(tracks: List<TrackEntry>, index: Int) {
    synchronized(lock) {
      queue = tracks
      currentIndex = if (tracks.isEmpty()) 0 else index.coerceIn(0, tracks.size - 1)
    }
  }

  fun updatePlayback(
    playing: Boolean = isPlaying,
    buffering: Boolean = isBuffering,
    loaded: Boolean = isLoaded,
    position: Double = positionSec,
    duration: Double = durationSec,
    index: Int = currentIndex,
  ) {
    synchronized(lock) {
      isPlaying = playing
      isBuffering = buffering
      isLoaded = loaded
      positionSec = position
      durationSec = duration
      currentIndex = if (queue.isEmpty()) 0 else index.coerceIn(0, queue.size - 1)
    }
    onPlaybackState?.invoke(stateMap())
  }

  fun updateSettings(
    repeat: String? = null,
    isShuffle: Boolean? = null,
    vol: Float? = null,
    ducked: Boolean? = null,
    rate: Float? = null,
    eq: String? = null,
    riff: String? = null,
  ) {
    synchronized(lock) {
      if (repeat != null) repeatMode = repeat
      if (isShuffle != null) shuffle = isShuffle
      if (vol != null) volume = vol.coerceIn(0f, 1f)
      if (ducked != null) voiceDucked = ducked
      if (rate != null) playbackRate = rate.coerceIn(0.5f, 2.0f)
      if (eq != null) eqPreset = eq
      if (riff != null) riffPhase = riff
    }
    onPlaybackState?.invoke(stateMap())
  }

  fun notifyTrackChanged(index: Int) {
    val trackId: String?
    synchronized(lock) {
      currentIndex = if (queue.isEmpty()) 0 else index.coerceIn(0, queue.size - 1)
      trackId = queue.getOrNull(currentIndex)?.id
    }
    onTrackChanged?.invoke(currentIndex, trackId)
  }

  fun notifyTrackFinished() {
    onTrackFinished?.invoke()
  }

  fun notifyError(message: String) {
    onError?.invoke(message)
  }

  fun findBestTrackMatch(rawQuery: String): SearchMatch? {
    val query = normalize(rawQuery)
    if (query.isEmpty()) return null
    val pool = synchronized(lock) { if (libraryTracks.isNotEmpty()) libraryTracks else queue }
    if (pool.isEmpty()) return null

    val queryTokens = tokenize(query)
    var bestTrack: TrackEntry? = null
    var bestScore = 0.0
    var bestType = "title"

    for (track in pool) {
      val title = normalize(track.title)
      val artist = normalize(track.artist)
      val score: Double
      val type: String
      when {
        title == query -> {
          score = 100.0
          type = "title"
        }
        title.contains(query) -> {
          score = 85.0
          type = "title"
        }
        artist == query -> {
          score = 82.0
          type = "artist"
        }
        artist.contains(query) -> {
          score = 72.0
          type = "artist"
        }
        else -> {
          val tScore = tokenOverlap(queryTokens, tokenize(title))
          val aScore = tokenOverlap(queryTokens, tokenize(artist))
          if (aScore > tScore) {
            score = aScore
            type = "artist"
          } else {
            score = tScore
            type = "title"
          }
        }
      }
      if (score >= 50.0 && score > bestScore) {
        bestTrack = track
        bestScore = score
        bestType = type
      }
    }

    val chosen = bestTrack ?: return null
    if (bestType == "artist") {
      val targetArtist = normalize(chosen.artist)
      val artistTracks = pool.filter { normalize(it.artist) == targetArtist }
      val list = if (artistTracks.isNotEmpty()) artistTracks else listOf(chosen)
      return SearchMatch(list[0], list, "artist")
    }
    return SearchMatch(chosen, pool, "title")
  }

  private fun normalize(value: String): String =
    value.lowercase()
      .replace(Regex("[^a-z0-9'\\s]"), " ")
      .replace(Regex("\\s+"), " ")
      .trim()

  private fun tokenize(value: String): List<String> =
    normalize(value).split(' ').filter { it.length >= 2 }

  private fun tokenOverlap(queryTokens: List<String>, targetTokens: List<String>): Double {
    if (queryTokens.isEmpty() || targetTokens.isEmpty()) return 0.0
    var matched = 0.0
    for (qt in queryTokens) {
      if (qt in targetTokens) {
        matched += 1.0
      } else if (qt.length >= 4 && targetTokens.any { it.length >= 4 && withinOneEdit(qt, it) }) {
        matched += 0.85
      }
    }
    return (matched / queryTokens.size) * 70.0
  }

  private fun withinOneEdit(a: String, b: String): Boolean {
    if (a == b) return true
    if (kotlin.math.abs(a.length - b.length) > 1) return false
    var i = 0
    var j = 0
    var edits = 0
    while (i < a.length && j < b.length) {
      if (a[i] == b[j]) {
        i++
        j++
      } else {
        edits++
        if (edits > 1) return false
        when {
          a.length > b.length -> i++
          b.length > a.length -> j++
          else -> {
            i++
            j++
          }
        }
      }
    }
    return edits + (a.length - i) + (b.length - j) <= 1
  }
}
