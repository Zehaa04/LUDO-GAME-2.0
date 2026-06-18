type SoundType = "roll" | "move" | "capture" | "goal" | "error";

function playTone(frequency: number, duration: number, type: OscillatorType = "sine") {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioContext = new AudioContextClass();

  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();

  oscillator.type = type;
  oscillator.frequency.value = frequency;

  gain.gain.setValueAtTime(0.08, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);

  oscillator.connect(gain);
  gain.connect(audioContext.destination);

  oscillator.start();
  oscillator.stop(audioContext.currentTime + duration);
}

export function playGameSound(sound: SoundType) {
  try {
    if (sound === "roll") {
      playTone(260, 0.08, "square");
      setTimeout(() => playTone(360, 0.08, "square"), 90);
      return;
    }

    if (sound === "move") {
      playTone(420, 0.08, "sine");
      return;
    }

    if (sound === "capture") {
      playTone(180, 0.12, "sawtooth");
      setTimeout(() => playTone(120, 0.14, "sawtooth"), 120);
      return;
    }

    if (sound === "goal") {
      playTone(420, 0.1, "sine");
      setTimeout(() => playTone(560, 0.1, "sine"), 120);
      setTimeout(() => playTone(720, 0.16, "sine"), 240);
      return;
    }

    if (sound === "error") {
      playTone(120, 0.14, "square");
    }
  } catch {
    // Browser blocked sound or audio context failed
  }
}
