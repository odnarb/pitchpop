export const voices = {
  B: { sound: 'kick', label: 'B', name: 'Kick', color: 'pink' },
  T: { sound: 'hat', label: 'T', name: 'Hi-hat', color: 'mint' },
  P: { sound: 'snare', label: 'PF', name: 'PF snare', color: 'gold' },
  K: { sound: 'k', label: 'K', name: 'K snare', color: 'gold' },
  S: { sound: 'open', label: 'Tss', name: 'Open hat', color: 'mint' },
  '-': { label: '–', name: 'Rest', color: 'gray' },
};

function lesson(title, intro, pattern, bpm, steps, division = 1) {
  return { title, intro, pattern, bpm, steps, division };
}

// A letter represents a slot. division is the number of slots per quarter note.
export const lessons = [
  lesson('Boots & cats', 'Say “boots and cats” twice. Drop the vowels and keep the four drum sounds.', 'BTKTBTKT', 84, [
    ['B', 'Start with the kick', 'Say “boots” in slow motion. Keep just the pop of your lips at the beginning. That low B is your kick.'],
    ['T', 'Add a tiny tick', 'Put your tongue behind your upper teeth. Release it with a dry T. Practice the pair B–T twice.'],
    ['K', 'Bring in the snare', 'Whisper a crisp K at the back of your mouth, then add another T. Join both halves into B–T–K–T.'],
  ]),
  lesson('Kick drum', 'Pop a short, low B with your lips. Keep the space between each kick completely quiet.', 'B-B-B-B-', 100, [
    ['B', 'Seal the lips', 'Relax your jaw and close your lips lightly. Silently shape the beginning of “boom.”'],
    ['B', 'Release the pop', 'Let a tiny puff of air part your lips. Stop before the “oom.” Aim for a low, round thump.'],
    ['B', 'Control the silence', 'Count to eight. Pop on the odd numbers and relax on the even ones. Keep each pop the same size.'],
  ]),
  lesson('Closed hi-hat', 'Tap out a crisp T behind your top teeth. Make every tick short enough to leave a gap.', 'TTTTTTTT', 96, [
    ['T', 'Find the contact point', 'Rest your tongue tip on the ridge just behind your upper teeth, as if starting “tick.”'],
    ['T', 'Clip the sound', 'Whisper the T alone. Let your tongue lift away and immediately return to stop the air.'],
    ['T', 'Make a clock', 'Repeat four quiet ticks, then four more. Listen for one clean edge per tick. Shorten any hiss.'],
  ]),
  lesson('PF snare', 'Turn a P into a sharp PF in one motion. Leave a beat of space after each snare.', 'P-P-P-P-', 104, [
    ['P', 'Build the attack', 'Close your lips as if saying “pop.” Release a small, unvoiced P. Keep the cheeks still.'],
    ['P', 'Catch the air', 'Let your upper teeth skim your lower lip right after the pop. The escaping air makes a short F.'],
    ['P', 'Fuse the two', 'Move the F closer to the P until they sound like one sharp burst. Reset your lips on the rests.'],
  ]),
  lesson('Outward K', 'Use the back of your tongue for a dry snare. Alternate two kicks with two K sounds.', 'BBKKBBKK', 86, [
    ['K', 'Start with “cat”', 'Whisper the word and notice the back of your tongue touching the roof of your mouth.'],
    ['K', 'Keep the crack', 'Drop the vowel. Release the back of your tongue quickly with a small outward puff and a relaxed jaw.'],
    ['B', 'Keep the lips free', 'Play B–B with your lips, then K–K with your tongue. Avoid closing the lips during K.'],
  ]),
  lesson('Open hi-hat', 'Switch between short ticks and a longer Tss. Let the hiss ring into the empty slot.', 'TTS-TTS-', 100, [
    ['T', 'Set the contrast', 'Make two closed ticks. Cut each one off as soon as your tongue moves.'],
    ['S', 'Let the air through', 'On the third T, leave a tiny gap near your teeth for a quiet S. Listen for a bright tail.'],
    ['S', 'Close on the rest', 'Let that hiss fade through the empty slot. Start the next T with a clean tongue tap.'],
  ]),
  lesson('Double kicks', 'Fit two lip pops into one beat. Keep the second kick as clear as the first.', 'BBTPTBBT', 72, [
    ['B', 'Practice the rebound', 'Pop once, then bring the lips back together immediately. Use two small bursts instead of one long breath.'],
    ['B', 'Count the pair', 'Count “one and two and.” Place B on “one” and another B on “and.”'],
    ['P', 'Add the backbeat', 'Let your tongue play the next T while the lips prepare the PF. Repeat the double kick later in the bar.'],
  ], 2),
  lesson('Offbeat hats', 'Keep the hats on the “ands.” Leave beat three empty without losing the pulse.', 'BTPT-TPT', 80, [
    ['T', 'Find the offbeat', 'Tap your foot four times. Say a T exactly halfway between each pair of taps.'],
    ['P', 'Anchor two and four', 'Add a PF when your foot lands on beats two and four. Keep the hats light.'],
    ['B', 'Make the gap count', 'Add a kick on one. Keep tapping through the empty third beat so the next T stays in time.'],
  ], 2),
  lesson('Snare switch', 'Alternate a lip snare and a tongue snare. Give both the same sharp attack.', 'BTPTBTKT', 84, [
    ['P', 'Mark beat two', 'Play B–T–PF–T. Listen to the quick burst of air that ends the snare.'],
    ['K', 'Answer on four', 'Keep the kick and hats unchanged. Swap PF for a dry K on the second pass.'],
    ['T', 'Balance the pair', 'Let the T after each snare start on time. If the PF runs long, shorten its hiss.'],
  ], 2),
  lesson('Half-time', 'Put a single snare on beat three. Keep the hats moving while the backbeat opens up.', 'BTTBPTTS', 92, [
    ['T', 'Count eighths', 'Count “one and two and three and four and.” Tick a light T on every syllable.'],
    ['P', 'Clear space for three', 'Replace “three” with a sharp PF. Keep that snare louder than the hats.'],
    ['S', 'Open the ending', 'Put kicks on one and the “and” of two. Let the very last hat ring out.'],
  ], 2),
  lesson('Broken beat', 'Shift the second kick ahead of beat three. Keep counting across the silence.', 'BTPB-TKS', 96, [
    ['B', 'Skip ahead', 'Play the first four slots B–T–PF–B. Land the second kick just after the snare.'],
    ['T', 'Hold the gap', 'Tap your foot on three without making a sound. Tuck a T halfway to beat four.'],
    ['K', 'Snap back', 'Land a K on four, followed by an open hat. Check the recording for a distinct gap after the second kick.'],
  ], 2),
  lesson('Tongue rolls', 'Thread fast T–K pairs between the kick and snare. Alternate the front and back of your tongue.', 'BTKTPTKT', 108, [
    ['T', 'Keep the tip light', 'Whisper a quick T from the front of your mouth. Keep your jaw still.'],
    ['K', 'Rock to the back', 'Answer with a K, then bring the tongue tip straight back for T. Repeat T–K–T slowly.'],
    ['P', 'Join the roll', 'Use a B to launch the first roll and PF to launch the second. Aim for equal space between all eight hits.'],
  ], 2),
  lesson('Sixteenth fill', 'Squeeze four sounds into each foot tap. Make two short groups of four.', 'BTTKBPTK', 60, [
    ['T', 'Subdivide the pulse', 'Count “one e and a, two e and a.” Start by ticking every syllable.'],
    ['K', 'End each group', 'Replace both “a” syllables with a crisp K. Place B on the numbers.'],
    ['P', 'Flip the accent', 'On the second “e,” replace the T with PF. Slow the tempo until the snare has its own space.'],
  ], 4),
  lesson('Drum & bass', 'Lock in a fast broken kick pattern with a tight snare on two and four.', 'BTPTTBKT', 148, [
    ['P', 'Place the snares', 'Count the four big beats. Put PF on two and K on four. Keep both hits short.'],
    ['B', 'Displace the kick', 'Play a B on one and another halfway between three and four. Tap your foot to keep the pulse steady.'],
    ['T', 'Fill in the hats', 'Add a light T in each free slot. Start below the target tempo, then increase it by five BPM at a time.'],
  ], 2),
  lesson('Final cut', 'Mix double kicks, an open hat and rapid snare changes into a two-bar finish.', 'BBPTKTBSBTKTPBTK', 122, [
    ['B', 'Launch with a double', 'Start B–B–PF–T. Make the second B small so your lips can reset for PF.'],
    ['S', 'Turn the corner', 'Follow with K–T–B–Tss. Close the open hat just before the kick starts the second bar.'],
    ['K', 'Finish the run', 'Play B–T–K–T, then PF–B–T–K. Keep the jaw loose and the final K right on the last slot.'],
  ], 2),
];

export function section(i) {
  return i < 6 ? 'Foundations' : i < 11 ? 'Grooves' : 'Advanced';
}

export const difficulties = [
  { name: 'Easy', bpm: 88, division: 1, chunks: ['BTKT', 'BTTK', 'BBKT', 'KTBT', 'BKTK'] },
  { name: 'Normal', bpm: 80, division: 2, chunks: ['BTPT', 'KTBB', 'BBKT', 'PBTT', 'TTKT', 'BTPS'] },
  { name: 'Expert', bpm: 124, division: 2, chunks: ['KTPB', 'BTKS', 'BPTK', 'TTBP', 'PBKT', 'KKTB'] },
];

export function challenge(difficulty, random = Math.random) {
  const { bpm, division, chunks } = difficulties[difficulty];
  // Draw each phrase once before reusing it. Even a slow round should
  // test several transitions, with no back-to-back identical phrases.
  const phrases = [];
  let pool = [...chunks];
  while (phrases.length < 6) {
    if (!pool.length) pool = chunks.filter(chunk => chunk !== phrases.at(-1));
    const [next] = pool.splice(Math.floor(random() * pool.length), 1);
    phrases.push(next);
  }
  const pattern = phrases.join('');
  return { title: 'Beat challenge', pattern, bpm, division };
}

export function sequence({ pattern, division }, bpm, count = 4) {
  const pulse = 60 / bpm;
  const start = count * pulse;
  const step = pulse / division;
  const slots = [...pattern].map((symbol, i) => ({
    sound: voices[symbol].sound, symbol, time: start + i * step, slot: i,
  }));
  const targets = slots.filter(s => s.sound);
  const duration = start + slots.length * step + Math.max(.12, .42 - step);
  return { pulse, start, step, slots, targets, duration };
}

export function award(progress, key, scorer) {
  const xp = Math.round(50 * scorer.accuracy / 100) + (scorer.hits && !progress.best[key] ? 10 : 0);
  const next = {
    xp: progress.xp + xp,
    best: { ...progress.best, [key]: Math.max(progress.best[key] || 0, scorer.accuracy) },
  };
  return { next, xp, levelUp: Math.floor(next.xp / 100) > Math.floor(progress.xp / 100) };
}
