package expo.modules.riffvoice

import org.junit.Assert.*
import org.junit.Test

class CommandGateTest {
  private fun words(phrase: String, confidence: Double = 0.95) = phrase.split(" ").map { CommandGate.Word(it, confidence) }

  @Test fun commandsRequireWakeWord() {
    val gate = CommandGate()
    assertNull(gate.accept(words("next"), 1000).command)
    assertNull(gate.accept(words("previous"), 2000).command)
    assertFalse(gate.accept(words("rip"), 3000).wake)
    assertEquals(0L, gate.deadline)
  }

  @Test fun wakeDucksForTwoSecondsAndAcceptsOneCommand() {
    val gate = CommandGate()
    assertTrue(gate.accept(words("hey riff"), 1000).wake)
    assertEquals(3000L, gate.deadline)
    assertEquals("next", gate.accept(words("play next"), 2000).command)
    assertEquals(0L, gate.deadline)
    assertNull(gate.accept(words("next"), 2200).command)
    assertNull(gate.accept(words("next"), 4000).command)
  }

  @Test fun commandAfterDeadlineIsIgnored() {
    val gate = CommandGate()
    gate.accept(words("riff"), 1000)
    assertFalse(gate.expire(2999))
    assertTrue(gate.expire(3000))
    assertNull(gate.accept(words("previous"), 3001).command)
  }

  @Test fun lowConfidenceAndAmbiguousSpeechNeverSkip() {
    val gate = CommandGate()
    assertFalse(gate.accept(words("riff", 0.89), 1000).wake)
    gate.accept(words("riff"), 2000)
    assertNull(gate.accept(words("previous", 0.69), 2100).command)
    assertNull(gate.accept(words("next previous"), 2200).command)
    assertNull(gate.accept(words("[unk] next"), 2300).command)
    assertEquals("previous", gate.accept(words("previous track"), 2400).command)
  }

  @Test fun singleUtteranceAndCancellationWork() {
    val gate = CommandGate()
    val result = gate.accept(words("riff play previous"), 1000)
    assertTrue(result.wake)
    assertEquals("previous", result.command)
    assertFalse(gate.accept(words("riff next"), 1100).wake)
    gate.accept(words("riff"), 3000)
    assertEquals("cancel", gate.accept(words("cancel"), 4000).command)
    assertEquals(0L, gate.deadline)
  }

  @Test fun leadingNoiseBeforeWakeWordStillWakes() {
    val gate = CommandGate()
    val noiseOnly = gate.accept(words("[unk]"), 1000)
    assertFalse(noiseOnly.wake)
    assertNull(noiseOnly.command)

    val noisyWake = gate.accept(words("[unk] riff"), 2000)
    assertTrue(noisyWake.wake)
    assertEquals(4000L, gate.deadline)

    assertTrue(gate.expire(4000))
    val noisyHeyWake = gate.accept(words("[unk] hey riff"), 5000)
    assertTrue(noisyHeyWake.wake)

    val noisySingle = gate.accept(words("[unk] riff next"), 20000)
    assertTrue(noisySingle.wake)
    assertEquals("next", noisySingle.command)

    val noisyCommand = gate.accept(words("riff [unk] next"), 25000)
    assertTrue(noisyCommand.wake)
    assertNull(noisyCommand.command)
  }

  @Test fun expandedPlaybackCommandsWork() {
    val gate = CommandGate()
    assertEquals("repeat", gate.accept(words("riff repeat song"), 1000).command)
    assertEquals("pause", gate.accept(words("riff pause"), 3000).command)
    assertEquals("resume", gate.accept(words("riff resume"), 5000).command)
    assertEquals("shuffle", gate.accept(words("riff shuffle"), 7000).command)
    assertEquals("previous", gate.accept(words("riff repeat the previous song"), 9000).command)
    assertEquals("next", gate.accept(words("riff play next song"), 11000).command)
    assertEquals("next", gate.accept(words("riff play the next song"), 13000).command)
  }

  @Test fun customWakeWordWorks() {
    val gate = CommandGate("nova")
    assertFalse(gate.accept(words("riff next"), 1000).wake)
    val result = gate.accept(words("hey nova play next song"), 2000)
    assertTrue(result.wake)
    assertEquals("next", result.command)
  }

  @Test fun standbyModeRequiresHeyPrefix() {
    val gate = CommandGate("riff")
    gate.standbyMode = true

    val bareWake = gate.accept(words("riff"), 1000)
    assertFalse(bareWake.wake)
    assertNull(bareWake.command)

    val bareCmd = gate.accept(words("riff next"), 2000)
    assertFalse(bareCmd.wake)
    assertNull(bareCmd.command)

    val heyWake = gate.accept(words("hey riff"), 3000)
    assertTrue(heyWake.wake)
    assertTrue(heyWake.standbyWake)
    assertNull(heyWake.command)

    val followUp = gate.accept(words("play blinding lights"), 4000)
    assertEquals("play_query", followUp.command)
    assertEquals("blinding lights", followUp.query)

    gate.standbyMode = false
    val activeWake = gate.accept(words("riff"), 7000)
    assertTrue(activeWake.wake)
    assertFalse(activeWake.standbyWake)
  }

  @Test fun voiceSearchQueryAndSpeakingExtensionWork() {
    val gate = CommandGate()
    val single = gate.accept(words("riff play blinding lights"), 1000)
    assertTrue(single.wake)
    assertEquals("play_query", single.command)
    assertEquals("blinding lights", single.query)

    assertTrue(gate.accept(words("riff"), 5000).wake)
    assertEquals(7000L, gate.deadline)
    gate.extendWhileSpeaking(6000)
    assertEquals(9000L, gate.deadline)

    val twoStep = gate.accept(words("play song by the weeknd"), 8000)
    assertEquals("play_query", twoStep.command)
    assertEquals("the weeknd", twoStep.query)
  }
}
