// Alert sounds, synthesized with the Web Audio API in the overlay page and in the dashboard. No audio files and no
// remote URLs: each sound is a few oscillator notes. f is the frequency in Hz, at the start and d the length in
// seconds, w the wave, to an optional frequency the note slides to, g its loudness against the others.
export const SOUNDS = Object.freeze({
  chime: [
    { f: 880, at: 0, d: 0.45, w: "sine", g: 0.9 },
    { f: 1318.5, at: 0.12, d: 0.7, w: "sine", g: 0.7 },
  ],
  coin: [
    { f: 987.8, at: 0, d: 0.09, w: "square", g: 0.35 },
    { f: 1318.5, at: 0.08, d: 0.4, w: "square", g: 0.35 },
  ],
  pop: [{ f: 620, at: 0, d: 0.16, w: "triangle", g: 1, to: 180 }],
  bell: [
    { f: 659.3, at: 0, d: 1.4, w: "sine", g: 0.8 },
    { f: 1318.5, at: 0, d: 0.9, w: "sine", g: 0.3 },
    { f: 1977, at: 0, d: 0.5, w: "sine", g: 0.15 },
  ],
});

/**
 * Plays notes on an AudioContext at volume 0 to 100. The overlay page embeds this function's source text, so it
 * must not use anything from outside its own body.
 */
export function playSound(context, notes, volume) {
  if (!context || !notes || !notes.length) return 0;
  const level = Math.max(0, Math.min(100, Number(volume) || 0)) / 100;
  if (!level) return 0;
  const master = context.createGain();
  master.gain.value = level * 0.4;
  master.connect(context.destination);
  const start = context.currentTime + 0.02;
  let played = 0;
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    const begin = start + note.at;
    const end = begin + note.d;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = note.w;
    oscillator.frequency.setValueAtTime(note.f, begin);
    if (note.to) oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
    gain.gain.setValueAtTime(0.0001, begin);
    gain.gain.exponentialRampToValueAtTime(note.g || 1, begin + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(master);
    oscillator.start(begin);
    oscillator.stop(end + 0.05);
    played++;
  }
  return played;
}
