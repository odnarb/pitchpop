// Original songs in 4/4. Each phrase covers two bars. Hyphens group the
// syllables of a word. The last beat number is the release of the final note.
const hook = ['We light up the night', [57, 60, 62, 60, 64], [0, 1, 2.5, 3.5, 4, 7], 'F C']
const glow = ['Catch me in the af-ter-glow', [59, 59, 62, 64, 67, 64, 62], [0, .5, 1.5, 2, 3, 4, 5, 7], 'Em C']

const scores = [
  {
    id: 'neon-skies', title: 'Neon Skies', artist: 'Luna Vale',
    genre: 'Synth-pop', difficulty: 'Easy', bpm: 108, intro: 'G', outro: 'C',
    phrases: [
      hook,
      ['Un-der ne-on skies', [64, 62, 60, 57, 59], [0, 1, 2, 3, 4, 7], 'Am G'],
      ['Street-lights in the rain', [60, 62, 60, 57, 60], [0, 1, 2.5, 3.5, 4, 7], 'Dm Am'],
      ['Danc-ing down the av-e-nue', [60, 62, 60, 57, 59, 60, 62], [0, .5, 1, 2.5, 3, 4, 5, 7], 'F G'],
      ['Take my hand a-gain', [57, 60, 62, 64, 60], [0, 1, 2, 3.5, 4, 7], 'Dm Am'],
      ['Let the cit-y fade from view', [60, 60, 62, 60, 62, 59, 62], [0, .5, 1, 2, 3, 4.5, 5, 7], 'F G'],
      hook,
      ['Un-der ne-on skies', [64, 62, 60, 62, 60], [0, 1, 2, 3, 4, 7.5], 'Am C'],
    ],
  },
  {
    id: 'sunday-honey', title: 'Sunday Honey', artist: 'Milo Sun',
    genre: 'Soul', difficulty: 'Easy', bpm: 84, intro: 'F', outro: 'F',
    phrases: [
      ['Sweet like Sun-day hon-ey', [62, 60, 58, 57, 60, 57], [0, 1.6, 2, 3, 4, 5, 7], 'Bb Am'],
      ['Soft as morn-ing rain', [58, 57, 55, 57, 60], [0, 1.6, 2, 3, 4, 7], 'Gm F'],
      ['Cof-fee on the bal-co-ny', [62, 60, 58, 60, 64, 60, 57], [0, .6, 1.6, 2.3, 3, 4, 5, 7], 'Bb Am'],
      ['You sing that sweet re-frain', [58, 58, 57, 55, 57, 60], [0, 1, 1.6, 2, 3.4, 4, 7.5], 'Gm F'],
    ],
  },
  {
    id: 'afterglow', title: 'Afterglow', artist: 'Nova Lane',
    genre: 'Dance', difficulty: 'Medium', bpm: 128, intro: 'D', outro: 'G',
    phrases: [
      glow,
      ['Reach for me be-fore I go', [59, 62, 67, 66, 64, 62, 57], [0, 1, 2, 3, 3.5, 4.5, 5, 7], 'G D'],
      ['Stars are fall-ing one by one', [64, 62, 59, 62, 64, 67, 64], [0, .5, 1.5, 2, 3, 4, 5, 7], 'Em C'],
      ['Col-ors bleed-ing in-to dawn', [62, 59, 62, 64, 66, 64, 62], [0, .5, 1.5, 2, 3, 4, 5, 7], 'G D'],
      ['Sec-onds slip be-tween our hands', [64, 62, 59, 62, 64, 67, 64], [0, .5, 1.5, 2, 3, 4, 5, 7], 'Em C'],
      ['One more beat and one last dance', [59, 62, 67, 67, 66, 64, 62], [0, 1, 2, 3, 3.5, 4.5, 5, 7], 'G D'],
      glow,
      ['Hold me till the lights turn low', [59, 62, 67, 66, 64, 62, 59], [0, .5, 1.5, 2, 3, 4, 5, 7], 'D G'],
    ],
  },
]

export const songs = scores.map(({ phrases, intro, outro, ...song }) => {
  const beat = 60 / song.bpm
  const notes = []
  const lines = phrases.map(([lyric, pitches, rhythm], i) => {
    let j = 0
    const time = n => (4 + i * 8 + rhythm[n]) * beat
    const words = lyric.split(' ').map(word => {
      const start = time(j)
      const text = word.replaceAll('-', '')
      for (const _ of word.split('-')) {
        notes.push({ start: time(j), end: time(j + 1) - .05, midi: pitches[j], text })
        j++
      }
      return { text, start, end: notes.at(-1).end }
    })
    return { start: words[0].start, end: words.at(-1).end, words }
  })
  return { ...song, notes, lines, duration: (phrases.length + 1) * 8 * beat }
})

// Bass note followed by four voices. Close voicings keep chord changes smooth.
const chords = {
  C:  [36, 52, 55, 60, 62],
  D:  [38, 50, 54, 57, 62],
  Dm: [38, 50, 53, 57, 60],
  Em: [40, 52, 55, 59, 62],
  F:  [41, 53, 57, 60, 64],
  G:  [43, 50, 55, 59, 62],
  Gm: [43, 50, 53, 58, 62],
  Am: [45, 52, 55, 57, 60],
  Bb: [46, 50, 53, 57, 62],
}

function arrange(song) {
  const { intro, outro, phrases } = scores.find(s => s.id === song.id)
  const changes = [intro, ...phrases.flatMap(p => p[3].split(' ')), outro]
  const beat = 60 / song.bpm
  const soul = song.genre === 'Soul'
  const dance = song.genre === 'Dance'
  const events = song.notes.map(note => ({
    voice: 'guide', midi: note.midi, start: note.start, duration: note.end - note.start, volume: .24,
  }))
  changes.forEach((name, bar) => {
    const [root, ...chord] = chords[name]
    const add = (voice, pos, volume, midi, length = 0) => {
      events.push({ voice, start: (bar * 4 + pos) * beat, volume, midi, duration: length * beat })
    }
    const keys = (pos, length, volume) => chord.forEach((n, i) => add('keys', pos + i * .012, volume, n, length))
    if (bar === changes.length - 1) {
      keys(0, 3.25, .071)
      add('bass', 0, .15, root, 2.5)
      return
    }
    if (!soul) chord.forEach(n => add('pad', 0, .064, n, 4))
    if (!bar) {
      // A four-count with a piano cue on beat three gives singers the pitch
      // before they have to sing it.
      keys(0, 3, .048)
      add('keys', 2, .16, song.notes[0].midi, 1.3)
      for (let b = 0; b < 4; b++) add('click', b, b ? .095 : .14)
      return
    }
    const chorus = bar <= 4 || bar > 12
    const kicks = dance ? [0, 1, 2, 3] : soul ? [0, 2.6] : bar % 2 ? [0, 2, 2.75] : [0, 1.5, 2]
    for (const b of kicks) add('kick', b, soul ? .26 : .38)
    for (const b of [1, 3]) add('clap', b, soul ? .12 : .21)
    for (let b = 0; b < 4; b++) {
      add('hat', b + (soul ? .6 : .5), soul ? .039 : .068)
      if (chorus || dance) add('hat', b, .026)
    }
    if (soul) {
      keys(0, 2.2, .077)
      keys(2.6, .9, .054)
      add('bass', 0, .19, root, 1.45)
      add('bass', 1.6, .12, root + 7, .5)
      add('bass', 2.6, .16, root, 1)
    } else if (dance) {
      for (let b = 0; b < 4; b++) {
        add('bass', b + .5, .22, root, .45)
        if (chorus) keys(b + .5, .38, .041)
        add('keys', b + .75, .055, chord[b] + 12, .27)
      }
    } else {
      add('bass', 0, .19, root, 1.35)
      add('bass', 1.5, .12, root + 12, .39)
      add('bass', 2, .17, root, 1.3)
      add('bass', 3.5, .1, root + 7, .38)
      const pattern = chorus ? [0, 2, 3, 1] : [1, 3]
      pattern.forEach((idx, i) => add('keys', i * 4 / pattern.length + .5, .081, chord[idx] + 12, .82))
    }
  })
  return events.sort((a, b) => a.start - b.start)
}

// A small sample bank is shared by successive plays. Looping a whole second
// of waveform lets us include stereo detuning with no per-frame synthesis.
const banks = new WeakMap()
const tau = 2 * Math.PI
const { sin, exp } = Math
function instruments(ctx) {
  if (banks.has(ctx)) return banks.get(ctx)
  function sample(seconds, rate, channels, synth) {
    const buffer = ctx.createBuffer(channels, Math.round(rate * seconds), rate)
    for (let channel = 0; channel < channels; channel++) {
      const data = buffer.getChannelData(channel)
      for (let i = 0; i < data.length; i++) data[i] = synth(i / rate, channel ? 1 : -1)
    }
    return buffer
  }
  function loop(fn) {
    return sample(1, 16000, 2, (t, side) => fn(tau * 128 * t, tau * t * side))
  }
  const warm = x => .65 * sin(x) + .21 * sin(2 * x) + .1 * sin(3 * x) + .04 * sin(4 * x)
  // Repeatable percussion, with a pitch sweep on the kick and two short
  // reflections on the clap. Differencing the noise brightens the hats.
  let seed = 1
  function noise() {
    seed = (seed * 16807) % 2147483647
    return seed / 1073741824 - 1
  }
  let last = 0
  const bank = {
    pad: loop((x, d) => .58 * warm(x) + .32 * warm(x + d) + .1 * warm(x - d)),
    bass: loop(x => .81 * sin(x) + .15 * sin(2 * x) + .04 * sin(3 * x)),
    keys: loop((x, d) => .8 * sin(x + .32 * sin(2 * x)) + .2 * sin(2 * x + d)),
    guide: loop((x, d) => .9 * warm(x + .04 * sin(3 * d)) + .1 * sin(x + d)),
    kick: sample(.52, 32000, 1, t => {
      const phase = tau * (51 * t + 4.6 * (1 - exp(-38 * t)))
      return sin(phase) * exp(-10 * t) + .17 * noise() * exp(-220 * t)
    }),
    hat: sample(.18, 32000, 1, t => {
      const next = noise()
      const hat = (next - last) * .6 * exp(-35 * t)
      last = next
      return hat
    }),
    clap: sample(.35, 32000, 2, t => {
      const burst = t < .024 ? exp(-130 * (t % .012)) : exp(-19 * (t - .024))
      return noise() * .74 * burst + .26 * sin(tau * 183 * t) * exp(-25 * t)
    }),
    click: sample(.12, 16000, 1, t => sin(tau * 1180 * t) * exp(-66 * t)),
  }
  banks.set(ctx, bank)
  return bank
}

// Attack in seconds, level at note-off, release in seconds.
const envelopes = {
  keys: [.005, .15, .16],
  pad: [.12, .8, .19],
  bass: [.008, .53, .048],
  guide: [.017, .81, .035],
}

export function playSong(ctx, song, when, offset, backingNode, guideNode) {
  const bank = instruments(ctx)
  const events = arrange(song)
  const backing = ctx.createGain()
  const guide = ctx.createGain()
  backing.connect(backingNode)
  guide.connect(guideNode)

  // A dotted eighth-note echo on the keys leaves the guide clean and isolated.
  const echo = ctx.createDelay()
  const wet = ctx.createGain()
  echo.delayTime.value = .75 * 60 / song.bpm
  wet.gain.value = .24
  echo.connect(wet)
  wet.connect(backing)

  const active = new Set()
  function schedule({ voice, midi, volume, start, duration }) {
    const buffer = bank[voice]
    const time = when + start - offset
    const onset = Math.max(when, time, ctx.currentTime)
    const end = time + (midi == null ? buffer.duration : duration)
    if (onset >= end) return
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const gain = ctx.createGain()
    source.connect(gain)
    gain.connect(voice === 'guide' ? guide : backing)
    if (voice === 'keys') gain.connect(echo)
    active.add(source)
    source.onended = () => active.delete(source)
    if (midi == null) {
      gain.gain.value = volume
      source.start(onset, onset - time)
      return
    }
    source.loop = true
    const rate = (440 / 128) * 2 ** ((midi - 69) / 12)
    source.playbackRate.value = rate
    const [attack, sustain, release] = envelopes[voice]
    const skip = onset - time
    const peak = volume * sustain ** (skip / duration)
    gain.gain.setValueAtTime(0, onset)
    gain.gain.linearRampToValueAtTime(peak, onset + Math.min(attack, (end - onset) / 2))
    gain.gain.exponentialRampToValueAtTime(volume * sustain, end)
    gain.gain.linearRampToValueAtTime(0, end + release)
    source.start(onset, (skip * rate) % buffer.duration)
    source.stop(end + release)
  }

  // Schedule against the audio clock, keeping only a short window of active
  // nodes on phones. Offline contexts need the entire graph before rendering.
  let next = 0
  let timer
  function enqueue() {
    const horizon = ctx.startRendering ? Infinity : ctx.currentTime + 1.2
    while (next < events.length && when + events[next].start - offset <= horizon) {
      schedule(events[next++])
    }
    if (next < events.length) timer = setTimeout(enqueue, 180)
  }
  enqueue()
  return {
    stop() {
      clearTimeout(timer)
      const now = ctx.currentTime
      for (const output of [backing, guide]) {
        output.gain.setValueAtTime(1, now)
        output.gain.linearRampToValueAtTime(0, now + .015)
      }
      for (const source of active) source.stop(now + .015)
      active.clear()
    },
  }
}
