export type GameSound = "roll" | "move" | "capture" | "goal" | "error";

const SOUND_SETTINGS: Record<GameSound, { frequency: number; duration: number }> = {
  roll: { frequency: 520, duration: 0.09 },
  move: { frequency: 420, duration: 0.08 },
  capture: { frequency: 180, duration: 0.16 },
  goal: { frequency: 760, duration: 0.2 },
  error: { frequency: 120, duration: 0.14 },
};

export function playGameSound(sound: GameSound | string) {
  try {
    const key = sound as GameSound;
    const setting = SOUND_SETTINGS[key];

    if (!setting) return;

    const AudioContextClass =
      window.AudioContext || (window as any).webkitAudioContext;

    if (!AudioContextClass) return;

    const audioContext = new AudioContextClass();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = setting.frequency;

    gainNode.gain.setValueAtTime(0.05, audioContext.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(
      0.001,
      audioContext.currentTime + setting.duration
    );

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    oscillator.start();
    oscillator.stop(audioContext.currentTime + setting.duration);

    oscillator.onended = () => {
      audioContext.close().catch(() => {});
    };
  } catch {
    // Sound darf niemals das Spiel crashen.
  }
}