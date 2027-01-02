/**
 * What kind of bouldering a block was: one tap on Free Bouldering (shown with its climbing style). It tells a limit
 * day from a social one, which the minutes and the load cannot: in climbers, overuse injury goes with how hard you climb
 * more clearly than with how much (systematic review, Quarmby et al. 2023, doi:10.3389/fspor.2023.1269870), so the time
 * spent near your limit is worth seeing on its own. Optional; absent on everything logged before it existed.
 */
export const BOULDER_KINDS = ["limit", "flash", "volume", "social"] as const;
export type BoulderKind = (typeof BOULDER_KINDS)[number];

export const BOULDER_KIND_LABEL: Record<BoulderKind, string> = {
  limit: "Limit",
  flash: "Flash",
  volume: "Volume",
  social: "Social",
};

/** One line each, for the picker's hint and the AI. */
export const BOULDER_KIND_HINT: Record<BoulderKind, string> = {
  limit: "projecting at or near your max, few long tries",
  flash: "new problems a bit below your max, one or two goes each",
  volume: "lots of easier problems, steady pace",
  social: "relaxed, with friends, long chats between goes",
};

export function isBoulderKind(v: unknown): v is BoulderKind {
  return typeof v === "string" && (BOULDER_KINDS as readonly string[]).includes(v);
}

/** The kind picker goes with the climbing-style picker (Free Bouldering and anything else that tracks a style). */
export function offersBoulderKind(activeParams: readonly string[]): boolean {
  return activeParams.includes("climbingStyle");
}
