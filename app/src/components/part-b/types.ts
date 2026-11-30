// Client-side shapes of the Part B API (docs/api.md), derived from the engine's read models
// so the contract has one definition. Type-only imports: nothing server-side is bundled.
import type { NidType, QuestionKind, Slot } from "@/content/types";
import type { promptPayload } from "@/engine/items";
import type { partBResults, sessionState } from "@/engine/view";

export type SessionState = ReturnType<typeof sessionState>;
export type PartBState = NonNullable<SessionState["partB"]>;
export type Attempt = PartBState["attempts"][number];
export type Prompt = ReturnType<typeof promptPayload>;
export type BResult = NonNullable<ReturnType<typeof partBResults>>[number];

export const CEED_SLOT_NAME: Record<Slot, string> = {
  sketching: "Sketching",
  creativity: "Creativity",
  visual: "Visual sensitivity",
  form: "Form sensitivity",
  "problem-id": "Problem identification",
};

export const NID_TYPE_NAME: Record<NidType, string> = {
  redesign: "Redesign for a user",
  sequence: "Sequence or storyboard",
  poster: "Poster or social post",
  symbols: "Symbols and expressions",
  "problem-solution": "Problem → solution",
  observation: "Observation drawing",
  story: "Story and illustration",
  "alternative-uses": "Alternative uses",
  screens: "Screens and layouts",
};

/** Name of a Part B engine question: a CEED slot or an NID type. */
export const SLOT_NAME: Record<QuestionKind, string> = { ...CEED_SLOT_NAME, ...NID_TYPE_NAME };

export const STEP_NAME: Record<string, string> = {
  read: "Read",
  ideas: "Ideas",
  commit: "Commit",
  draw: "Draw",
};

/** What each question's palette cell says about it. */
export const PROGRESS_NAME: Record<string, string> = {
  unseen: "not opened",
  open: "in progress",
  skipped: "skipped",
  committed: "committed",
  done: "done",
  out: "out of time",
};

/** Short names for the live screen's top line (fits 360 px). */
export const KIND_SHORT: Record<string, string> = {
  "b-drill": "Drill",
  "b-mock": "Mock",
  "b-past-paper": "Past paper",
  full: "Full exam",
  "nid-paper": "NID paper",
  "nid-drill": "NID question",
};

export const KIND_NAME: Record<string, string> = {
  "b-drill": "Single drill",
  "b-mock": "Part B mock",
  "b-past-paper": "Part B past paper",
  full: "Full exam",
  "nid-paper": "NID Prelims paper",
  "nid-drill": "NID single question",
};

/** m:ss for seconds-to-commit and other second counts. */
export function mmss(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "–";
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
