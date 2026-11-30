import { describe, expect, it } from "vitest";
import { NID_TYPES } from "@/content/types";
import { ApiError } from "@/engine/errors";
import { dashboard, history, today } from "@/engine/progress";
import { attempts, changeQuestionStep, commit, createSession, finish, quit } from "@/engine/session";
import { sessionState } from "@/engine/view";
import { T0, makeCtx } from "./fixtures";

const S = 1000;
const M = 60 * S;

function expectApiError(fn: () => unknown, status: number) {
  try {
    fn();
  } catch (e) {
    expect((e as ApiError).status).toBe(status);
    return;
  }
  throw new Error("expected ApiError");
}

describe("NID Prelims (spec §5.8)", () => {
  it("full paper: 6 min read-all, six questions of six distinct NID types at 28 min, 180 min wall", () => {
    const ctx = makeCtx();
    const s = createSession(ctx, { kind: "nid-paper", mode: "hard" });
    expect(s.ends_at - s.started_at).toBe(180 * M);
    expect(s.config.partB).toEqual({ readAll: 360, budget: 1680, total: 10800 });
    const atts = attempts(ctx.db, s.id);
    expect(atts).toHaveLength(6);
    expect(new Set(atts.map((a) => a.slot)).size).toBe(6);
    expect(atts.every((a) => (NID_TYPES as string[]).includes(a.slot) && a.prompt_id.startsWith("nid-"))).toBe(true);
    const st = sessionState(ctx, s.id);
    expect(st.partB!.readAll).toBe(true);
    expect(st.partB!.attempts[0].prompt).toMatchObject({ exam: "NID" });
  });

  it("question script: Read 2 · Ideas to 9 · Commit by 10 · Draw to 26 · Buffer to 28, forced to the second", () => {
    const ctx = makeCtx();
    const s = createSession(ctx, { kind: "nid-drill", nidType: "redesign", mode: "hard" });
    expect(s.ends_at - s.started_at).toBe(28 * M);
    expect(attempts(ctx.db, s.id)[0].slot).toBe("redesign");
    const at = (ms: number) => {
      ctx.clock.t = T0 + ms;
      return sessionState(ctx, s.id).partB!.attempts[0];
    };
    expect(at(2 * M - 1).step).toBe("read");
    expect(at(2 * M).step).toBe("ideas");
    expect(at(9 * M - 1).step).toBe("ideas");
    expect(at(9 * M).step).toBe("commit");
    expect(at(10 * M - 1).status).toBe("pending");
    expect(at(10 * M)).toMatchObject({ status: "committed", autoCommitted: true, secondsToCommit: 600, step: "draw" });
    expect(at(0).script.map((x) => x.name)).toEqual(["Read", "Ideas", "Commit", "Draw", "Buffer"]);
    ctx.clock.t = T0 + 28 * M;
    expect(sessionState(ctx, s.id).session.status).toBe("completed");
  });

  it("drill: least-practised NID type when none is picked; unknown type refused", () => {
    const ctx = makeCtx();
    const first = createSession(ctx, { kind: "nid-drill" });
    expect(first.config.nidType).toBe(NID_TYPES[0]);
    changeQuestionStep(ctx, first.id, 0, "ideas");
    commit(ctx, first.id, 0);
    finish(ctx, first.id);
    expect(createSession(ctx, { kind: "nid-drill" }).config.nidType).toBe(NID_TYPES[1]);
    quit(ctx, sessionState(ctx, 2).session.id);
    expectApiError(() => createSession(ctx, { kind: "nid-drill", nidType: "sketching" as never }), 400);
  });

  it("NID and CEED stay apart: history, dashboards, Today, CEED least-practised slot", () => {
    const ctx = makeCtx();
    const n = createSession(ctx, { kind: "nid-drill", nidType: "poster", mode: "easy" });
    changeQuestionStep(ctx, n.id, 0, "ideas");
    ctx.advance(30 * S);
    commit(ctx, n.id, 0);
    finish(ctx, n.id);

    expect(history(ctx).map((h) => h.kind)).toEqual([]);
    expect(history(ctx, undefined, "nid").map((h) => h.kind)).toEqual(["nid-drill"]);
    expect(dashboard(ctx).partB.attempts).toHaveLength(0);
    const nidDash = dashboard(ctx, undefined, "nid");
    expect(nidDash.partB.attempts).toHaveLength(1);
    expect(Object.keys(nidDash.partB.perSlot)).toEqual(NID_TYPES);
    expect(nidDash.partB.perSlot.poster).toMatchObject({ attempts: 1, medianSecondsToCommit: 30 });

    const t = today(ctx);
    expect(t.habits.rows.find((r) => r.key === "partB")!.done.some(Boolean)).toBe(false);
    expect(t.last7Days.sessions).toBe(0);
    expect(t.last7Days.medianSecondsToCommit).toBeNull();

    // A CEED drill afterwards: still the first CEED slot as least practised, and it shows only under CEED.
    const c = createSession(ctx, { kind: "b-drill", mode: "easy" });
    expect(c.config.slot).toBe("sketching");
    changeQuestionStep(ctx, c.id, 0, "ideas");
    commit(ctx, c.id, 0);
    finish(ctx, c.id);
    expect(history(ctx).map((h) => h.kind)).toEqual(["b-drill"]);
    expect(history(ctx, undefined, "nid").map((h) => h.kind)).toEqual(["nid-drill"]);
    expect(dashboard(ctx, undefined, "nid").partB.attempts).toHaveLength(1);
  });

  it("a paper needs six NID prompts", () => {
    const ctx = makeCtx();
    ctx.content = { ...ctx.content, nidPrompts: ctx.content.nidPrompts.slice(0, 4) };
    expectApiError(() => createSession(ctx, { kind: "nid-paper" }), 422);
  });
});
