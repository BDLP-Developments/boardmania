// The sound for when the time is up. It's made here, so there's no file to wait for.

let audio: AudioContext | undefined;

/** Browsers only allow sound after a tap, so do this during one. */
export function getSoundReady() {
  try {
    audio ??= new AudioContext();
    wakeSound();
  } catch { /* Then it stays quiet. */ }
}

/** Phones stop the sound while another app is open. This gets it going again, if the browser lets it without a tap. */
export function wakeSound() {
  if (audio && audio.state !== 'running') audio.resume().catch(() => {});
}

const NOTES = [[0, 784], [.16, 988], [.32, 1319]]; // When each starts, in seconds, and how high it is.

/** Whether it can make a sound now, or could in a moment. */
export const hasSound = () => audio !== undefined;

/** `still` says whether the sound still makes sense, if the browser made it wait. */
export async function ring(still: () => boolean) {
  if (!audio) return;
  const asked = Date.now();
  const plays = () => audio?.state === 'running';
  try {
    if (!plays()) await audio.resume();
  } catch {
    return;
  }
  if (!plays() || !still() || Date.now() - asked > 1000) return; // It may have taken until a later tap.
  for (const [after, pitch] of NOTES) {
    const start = audio.currentTime + after;
    const note = new OscillatorNode(audio, { type: 'triangle', frequency: pitch });
    const volume = new GainNode(audio, { gain: 0 });
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(.5, start + .01); // A sudden start or end would click.
    volume.gain.exponentialRampToValueAtTime(.001, start + .6);
    note.connect(volume).connect(audio.destination);
    note.start(start);
    note.stop(start + .6);
  }
}
