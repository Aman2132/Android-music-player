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

  @Test fun wakeDucksForSevenSecondsAndAcceptsOneCommand() {
    val gate = CommandGate()
    assertTrue(gate.accept(words("hey riff"), 1000).wake)
    assertEquals(8000L, gate.deadline)
    assertEquals("next", gate.accept(words("play next"), 2000).command)
    assertEquals(0L, gate.deadline)
    assertNull(gate.accept(words("next"), 2200).command)
    assertNull(gate.accept(words("next"), 4000).command)
  }

  @Test fun commandAfterDeadlineIsIgnored() {
    val gate = CommandGate()
    gate.accept(words("riff"), 1000)
    assertFalse(gate.expire(7999))
    assertTrue(gate.expire(8000))
    assertNull(gate.accept(words("previous"), 8001).command)
  }

  @Test fun lowConfidenceAndAmbiguousSpeechNeverSkip() {
    val gate = CommandGate()
    assertFalse(gate.accept(words("riff", 0.79), 1000).wake)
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
    assertEquals(9000L, gate.deadline)

    assertTrue(gate.expire(9000))
    val noisyHeyWake = gate.accept(words("[unk] hey riff"), 10000)
    assertTrue(noisyHeyWake.wake)

    val noisySingle = gate.accept(words("[unk] riff next"), 20000)
    assertTrue(noisySingle.wake)
    assertEquals("next", noisySingle.command)

    val noisyCommand = gate.accept(words("riff [unk] next"), 25000)
    assertTrue(noisyCommand.wake)
    assertNull(noisyCommand.command)
  }
}
