import type { Color } from "../types/gameSnapshot";

export const GUEST_COLOR_ORDER: Color[] = ["red", "green", "yellow", "blue"];

export function applyGuestColorOrdering(players: any[]) {
  const ordered = [...players];
  for (let i = 0; i < ordered.length && i < GUEST_COLOR_ORDER.length; i++) {
    ordered[i] = {
      ...ordered[i],
      color: GUEST_COLOR_ORDER[i],
    };
  }
  return ordered;
}
