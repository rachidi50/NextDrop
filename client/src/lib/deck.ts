import { create } from 'zustand';
import { startBeat } from './beat';
/** Shared state of the hero turntable. `speed` is written every frame, outside React. */
export const useDeck = create<{ playing: boolean; sound: boolean; toggle(): void }>((set, get) => ({
  playing: true, sound: false,
  toggle() {
    // First press turns the sound on; browsers only allow audio after a gesture.
    if (!get().sound) { void startBeat(); set({ sound: true, playing: true }); } else set({ playing: !get().playing });
  },
}));
export const deck = { speed: 1 };
