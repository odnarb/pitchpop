import { test } from 'node:test'
import assert from 'node:assert/strict'
import { songs, playSong } from '../src/songs.js'
import { detectPitch } from '../src/pitch.js'

test('every lyric syllable has a playable note inside its word and line', () => {
  assert.equal(new Set(songs.map(s => s.id)).size, songs.length)
  for (const song of songs) {
    const { notes, lines, duration } = song
    assert.equal(notes[0].start, 4 * 60 / song.bpm)
    assert.ok(notes.at(-1).end < duration)
    let index = 0
    for (const line of lines) {
      assert.equal(line.start, line.words[0].start)
      assert.equal(line.end, line.words.at(-1).end)
      for (const word of line.words) {
        assert.equal(word.start, notes[index].start)
        while (notes[index]?.start < word.end) {
          const note = notes[index]
          assert.equal(note.text, word.text)
          assert.ok(Number.isInteger(note.midi))
          assert.ok(note.end - note.start > .15)
          if (index) assert.ok(notes[index - 1].end <= note.start)
          index++
        }
        assert.equal(notes[index - 1].end, word.end)
      }
    }
    assert.equal(index, notes.length)
  }
})

// Record Web Audio events without relying on an audio device or wall-clock timers.
function capture(song, offset = 0) {
  const sources = []
  const guide = {}
  const node = () => ({ connect(output) { this.output = output } })
  const ctx = {
    currentTime: 0,
    startRendering() {},
    createBuffer(count, length, sampleRate) {
      const data = Array.from({ length: count }, () => new Float32Array(length))
      return { duration: length / sampleRate, getChannelData: i => data[i] }
    },
    createBufferSource() {
      return {
        ...node(), playbackRate: { value: 1 },
        start(time, skip) {
          this.time = time
          this.skip = skip
          this.isGuide = this.output.output.output === guide
          sources.push(this)
        },
        stop(time) { this.stopTime = time },
      }
    },
    createDelay: () => ({ ...node(), delayTime: {} }),
    createGain: () => ({
      ...node(),
      gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} },
    }),
  }
  const player = playSong(ctx, song, 1, offset, {}, guide)
  return { player, sources, melody: sources.filter(s => s.isGuide) }
}

test('the actual guide waveform matches the chart in pitch and timing', () => {
  for (const song of songs) {
    const { melody, sources } = capture(song)
    assert.ok(sources.length > melody.length)
    assert.equal(melody.length, song.notes.length)
    melody.forEach((source, i) => {
      const note = song.notes[i]
      assert.equal(source.time, 1 + note.start)
      const data = source.buffer.getChannelData(0)
      const step = source.playbackRate.value * data.length / 48000
      const audio = Float32Array.from({ length: 2048 }, (_, j) => data[Math.floor(j * step)])
      const pitch = detectPitch(audio, 48000)
      assert.ok(Math.abs(pitch.midi - note.midi) < .1)
    })
  }
})

test('seeking into a held note resumes it immediately and stop cancels future notes', () => {
  const song = songs[0]
  const { player, sources, melody } = capture(song, song.notes[4].start + .2)
  assert.equal(melody.length, song.notes.length - 4)
  assert.equal(melody[0].time, 1)
  assert.ok(melody[0].skip > 0)
  for (const source of sources) assert.ok(source.time >= 1)
  player.stop()
  for (const source of sources) assert.ok(source.stopTime < 1)
})
