package expo.modules.riffvoice

/** In-process bridge; microphone audio and transcripts never leave the recognizer. */
internal object RiffEvents {
  @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null
  @Volatile var snapshot: Map<String, Any?> = mapOf("phase" to "off", "message" to "Riff is off")
    private set

  fun state(phase: String, message: String, input: String? = null) {
    snapshot = mapOf("phase" to phase, "message" to message, "input" to input)
    listener?.invoke(snapshot)
  }

  fun command(command: String, query: String? = null) {
    val payload = if (query != null) {
      mapOf("command" to command, "query" to query)
    } else {
      mapOf("command" to command)
    }
    listener?.invoke(payload)
  }
}
