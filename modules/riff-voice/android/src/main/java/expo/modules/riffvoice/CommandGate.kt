package expo.modules.riffvoice

/** Conservative, two-step command gate. No fuzzy matching of the wake word. */
internal class CommandGate(initialWakeWord: String = DEFAULT_WAKE_WORD) {
  companion object {
    const val DEFAULT_WAKE_WORD = "riff"
    const val COMMAND_WINDOW_MS = 2000L
    const val SPEAKING_EXTENSION_MS = 3000L
    const val WAKE_CONFIDENCE = 0.90
    private val SEARCH_PREFIXES = setOf("play", "search", "find")
    private val FILLER_WORDS = setOf("song", "track", "music", "by")
    private val ARTICLES = setOf("the", "this", "a")

    fun normalizeWakeWord(raw: String?): String {
      val firstWord = (raw ?: "")
        .lowercase()
        .replace(Regex("[^a-z\\s]"), " ")
        .trim()
        .split(Regex("\\s+"))
        .firstOrNull { it.length >= 2 }
      return firstWord ?: DEFAULT_WAKE_WORD
    }
  }

  data class Word(val text: String, val confidence: Double)
  data class Decision(
    val wake: Boolean = false,
    val command: String? = null,
    val query: String? = null,
    val standbyWake: Boolean = false,
  )

  var wakeWord: String = normalizeWakeWord(initialWakeWord)
    private set
  var standbyMode: Boolean = false
  var deadline = 0L
    private set
  private var cooldownUntil = 0L

  fun setWakeWord(raw: String) {
    wakeWord = normalizeWakeWord(raw)
  }

  fun expire(now: Long): Boolean {
    if (deadline == 0L || now < deadline) return false
    deadline = 0L
    return true
  }

  fun extendWhileSpeaking(now: Long) {
    if (deadline != 0L && now < deadline) {
      deadline = maxOf(deadline, now + SPEAKING_EXTENSION_MS)
    }
  }

  fun accept(words: List<Word>, now: Long): Decision {
    expire(now)
    if (now < cooldownUntil || words.isEmpty()) return Decision()
    val firstKnown = words.indexOfFirst { it.text != "[unk]" }
    if (firstKnown < 0) return Decision()
    val hasHey = words[firstKnown].text == "hey"
    val wakeIndex = if (hasHey) firstKnown + 1 else firstKnown
    val wakeMatched = words.getOrNull(wakeIndex)?.let {
      it.text == wakeWord && it.confidence >= WAKE_CONFIDENCE
    } == true
    val wake = if (standbyMode) hasHey && wakeMatched else wakeMatched
    val isStandbyWake = wake && standbyMode
    if (deadline == 0L && !wake) return Decision()
    if (wake) deadline = now + COMMAND_WINDOW_MS
    val commandWords = if (wake) words.drop(wakeIndex + 1) else words
    val normalizedPhrase = commandWords
      .filter { it.text !in ARTICLES }
      .joinToString(" ") { it.text }
    val fixed = when (normalizedPhrase) {
      "next", "play next", "next song", "next track", "play next song", "play next track", "skip", "skip song", "skip track" -> "next"
      "previous", "play previous", "previous song", "previous track", "play previous song", "play previous track", "go back",
      "repeat previous", "repeat previous song", "repeat previous track" -> "previous"
      "repeat", "repeat song", "repeat track", "restart", "restart song", "play again", "start over" -> "repeat"
      "pause", "pause music", "pause song", "stop", "stop music" -> "pause"
      "resume", "play", "continue", "unpause", "resume music" -> "resume"
      "shuffle", "toggle shuffle", "shuffle on", "shuffle off" -> "shuffle"
      "cancel", "never mind" -> "cancel"
      else -> null
    }
    if (fixed != null && commandWords.all { it.confidence >= 0.7 }) {
      deadline = 0L
      cooldownUntil = now + 1200
      return Decision(wake, fixed, standbyWake = isStandbyWake)
    }

    val firstCmdWord = commandWords.firstOrNull()?.text
    if (firstCmdWord in SEARCH_PREFIXES && commandWords.size >= 2) {
      val rest = commandWords.drop(1)
        .dropWhile { it.text in FILLER_WORDS }
        .filter { it.text != "[unk]" && it.text.isNotBlank() }
      if (rest.isNotEmpty()) {
        val avgConf = rest.sumOf { it.confidence } / rest.size
        if (avgConf >= 0.65) {
          val query = rest.joinToString(" ") { it.text }
          deadline = 0L
          cooldownUntil = now + 1200
          return Decision(wake, "play_query", query, standbyWake = isStandbyWake)
        }
      }
    }

    return Decision(wake, standbyWake = isStandbyWake)
  }
}
