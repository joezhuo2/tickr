export type AlertSound = "none" | "chime" | "bell" | "beep" | "alarm";

export const ALERT_SOUNDS: { key: AlertSound; label: string }[] = [
  { key: "none", label: "None" },
  { key: "chime", label: "Chime" },
  { key: "bell", label: "Bell" },
  { key: "beep", label: "Beep" },
  { key: "alarm", label: "Alarm" },
];

export interface Tone { freq: number; start: number; dur: number; wave: OscillatorType; gain: number }

const note = (freq: number, start: number, dur: number, wave: OscillatorType = "sine", gain = 0.25): Tone => ({ freq, start, dur, wave, gain });

export function tones(sound: string): Tone[] {
  switch (sound) {
    case "chime": return [note(880, 0, 0.35), note(1320, 0.12, 0.5)];
    case "bell": return [note(660, 0, 1.2, "triangle", 0.3), note(1320, 0, 0.8, "sine", 0.1)];
    case "beep": return [note(1000, 0, 0.12, "square", 0.12), note(1000, 0.2, 0.12, "square", 0.12)];
    case "alarm": return [0, 0.25, 0.5, 0.75].map((s, i) => note(i % 2 ? 660 : 880, s, 0.2, "sawtooth", 0.12));
    default: return [];
  }
}

export function soundLength(list: readonly Tone[]): number {
  return list.reduce((m, t) => Math.max(m, t.start + t.dur), 0);
}

export function playAlertSound(sound: string): void {
  const list = tones(sound);
  if (!list.length) return;
  try {
    const ctx = new AudioContext();
    const t0 = ctx.currentTime + 0.02;
    for (const t of list) {
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.type = t.wave;
      osc.frequency.value = t.freq;
      amp.gain.setValueAtTime(0.0001, t0 + t.start);
      amp.gain.exponentialRampToValueAtTime(t.gain, t0 + t.start + 0.01);
      amp.gain.exponentialRampToValueAtTime(0.0001, t0 + t.start + t.dur);
      osc.connect(amp).connect(ctx.destination);
      osc.start(t0 + t.start);
      osc.stop(t0 + t.start + t.dur + 0.02);
    }
    setTimeout(() => void ctx.close().catch(() => {}), (soundLength(list) + 0.3) * 1000);
  } catch {
    /* audio unavailable */
  }
}
