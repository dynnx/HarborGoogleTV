import { subling } from "./engine";

let playing: HTMLAudioElement | null = null;
let address = "";
let latest = 0;

export function stopSublingVoice(): void {
  latest += 1;
  playing?.pause();
  playing = null;
  if (address) URL.revokeObjectURL(address);
  address = "";
}

/** Says a word or a line. The sound is an MP3; the app's rules allow blob: but not data: there. */
export async function saySubling(text: string, lang: string): Promise<void> {
  stopSublingVoice();
  const mine = latest;
  const sound = atob(await subling.speech(text, lang));
  if (mine !== latest) return;
  const bytes = Uint8Array.from(sound, (c) => c.charCodeAt(0));
  address = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
  playing = new Audio(address);
  await playing.play();
}
