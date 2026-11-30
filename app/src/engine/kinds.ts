export type Kind =
  | "mock"
  | "drill"
  | "revisit"
  | "past-paper"
  | "b-drill"
  | "b-mock"
  | "b-past-paper"
  | "full"
  | "nid-paper"
  | "nid-drill";
export const KINDS: Kind[] = ["mock", "drill", "revisit", "past-paper", "b-drill", "b-mock", "b-past-paper", "full", "nid-paper", "nid-drill"];

// NID Prelims sessions (spec §5.8) run on the Part B question engine but are tracked apart from CEED.
export const NID_KINDS: Kind[] = ["nid-paper", "nid-drill"];
export const isNid = (k: string) => k === "nid-paper" || k === "nid-drill";
/** SQL fragment: the session row `s` is (or is not) an NID session. */
export const NID_SQL = "s.kind IN ('nid-paper', 'nid-drill')";
export const CEED_SQL = "s.kind NOT IN ('nid-paper', 'nid-drill')";

export const hasPartA = (k: Kind) => k === "mock" || k === "drill" || k === "revisit" || k === "past-paper" || k === "full";
export const hasPartB = (k: Kind) => k === "b-drill" || k === "b-mock" || k === "b-past-paper" || k === "full" || isNid(k);
