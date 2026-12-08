package expo.modules.riffvoice

/** Conservative, two-step command gate. No fuzzy matching of the wake word. */
internal class CommandGate {
  data class Word(val text: String, val confidence: Double)
  data class Decision(val wake: Boolean = false, val command: String? = null)
  var deadline = 0L
    private set
  private var cooldownUntil = 0L

  fun expire(now: Long): Boolean {
    if (deadline == 0L || now < deadline) return false
    deadline = 0L
    return true
  }

  fun accept(words: List<Word>, now: Long): Decision {
    expire(now)
    if (now < cooldownUntil || words.isEmpty()) return Decision()
    val firstKnown = words.indexOfFirst { it.text != "[unk]" }
    if (firstKnown < 0) return Decision()
    val wakeIndex = if (words[firstKnown].text == "hey") firstKnown + 1 else firstKnown
    val wake = words.getOrNull(wakeIndex)?.let { it.text == "riff" && it.confidence >= 0.8 } == true
    if (deadline == 0L && !wake) return Decision()
    if (wake) deadline = now + 7000
    val commandWords = if (wake) words.drop(wakeIndex + 1) else words
    val phrase = commandWords.joinToString(" ") { it.text }
    val command = when (phrase) {
      "next", "play next", "next song", "next track", "skip" -> "next"
      "previous", "play previous", "previous song", "previous track", "go back" -> "previous"
      "cancel" -> "cancel"
      else -> null
    }
    if (command != null && commandWords.all { it.confidence >= 0.7 }) {
      deadline = 0L
      cooldownUntil = now + 1200
      return Decision(wake, command)
    }
    return Decision(wake)
  }
}
