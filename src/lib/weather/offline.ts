/**
 * Weather offline on Home (2.12 of docs/ux-overhaul-plan.md): one line "Weather offline · Retry", not an
 * "unavailable · Retry" row per crag plus a Weather card saying the same.
 */
export interface WeatherState { snapshot: unknown | null; unavailable: boolean }

/** No forecast to show and the last fetch failed. A stale snapshot still shows, so it is not offline. */
export const isOffline = (s: WeatherState | undefined): boolean => !!s && s.unavailable && !s.snapshot;

/** How the Crags card shows: its rows; one offline line (every crag offline); or nothing (the Weather card already says so). */
export function cragsView(crags: (WeatherState | undefined)[], home: WeatherState, weatherCardShown: boolean): "rows" | "line" | "hidden" {
  if (crags.length === 0 || !crags.every(isOffline)) return "rows";
  return weatherCardShown && isOffline(home) ? "hidden" : "line";
}
