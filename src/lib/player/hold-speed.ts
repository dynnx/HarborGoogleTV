// Shared by the play/pause key and the video surface so a hold feels the same
// wherever it starts. The delay is what separates a tap (play/pause) from a
// hold (speed up); below it every press is a normal click.
export const HOLD_SPEED_DELAY_MS = 350;
export const HOLD_SPEED_RATE = 2;
/** In every speed menu. */
export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export const HOLD_SPEED_RATES = [1.5, 1.75, 2, 2.5, 3];

/**
 * A hold never slows playback down: at 1x it goes to the chosen speed, and above
 * that it keeps the rate the viewer already has.
 */
export function holdSpeedRate(baseRate: number, chosen: number = HOLD_SPEED_RATE): number {
  return Math.max(HOLD_SPEED_RATES.includes(chosen) ? chosen : HOLD_SPEED_RATE, baseRate);
}
