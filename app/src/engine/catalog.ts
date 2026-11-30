// What the start screens can offer: papers, topics, slots, playbooks, pool counts.
import { NID_TYPES, SLOTS, TOPICS } from "../content/types";
import { NID_SQL } from "./kinds";
import { getSettings } from "./settings";
import { type Ctx, poolState } from "./session";
import { isEligible, leastPractisedNidType } from "./selection";

export function catalog(ctx: Ctx) {
  const { content, generators, db } = ctx;
  const pool = poolState(db);
  const sittings = db
    .prepare(
      `SELECT COALESCE(json_extract(config, '$.paperId'), json_extract(config, '$.bPaperId')) AS paper, COUNT(*) AS n
       FROM sessions WHERE kind IN ('past-paper', 'b-past-paper') GROUP BY paper`,
    )
    .all() as { paper: string; n: number }[];
  const sat = new Map(sittings.map((r) => [r.paper, r.n]));
  return {
    serverNow: ctx.now(),
    defaultMode: getSettings(db).lastMode,
    papers: content.papers
      .filter((p) => p.pastPaperEligible)
      .sort((a, b) => b.year - a.year || a.id.localeCompare(b.id))
      .map((p) => ({
        id: p.id,
        exam: p.exam,
        year: p.year,
        label: p.label,
        durationMin: p.durationMin,
        totalMarks: p.totalMarks,
        questionCount: p.questionIds.length,
        cutoff: p.cutoff,
        sittings: sat.get(p.id) ?? 0,
      })),
    bPapers: [...content.bPapers]
      .sort((a, b) => b.year - a.year)
      .map((p) => ({ id: p.id, year: p.year, label: p.label, durationMin: p.durationMin, sittings: sat.get(p.id) ?? 0 })),
    topics: TOPICS.map((t) => ({
      topic: t,
      eligible: content.questions.filter((q) => q.topic === t && isEligible(q, pool)).length,
      unseen: content.questions.filter((q) => q.topic === t && isEligible(q, pool) && !pool.seen.has(q.id)).length,
      generators: generators.filter((g) => g.topic === t).map((g) => ({ id: g.id, formats: g.formats })),
    })),
    slots: SLOTS.map((s) => ({
      slot: s,
      prompts: content.prompts.filter((p) => p.slot === s).length,
      unseen: content.prompts.filter((p) => p.slot === s && !pool.seen.has(p.id)).length,
    })),
    playbooks: content.playbooks,
    counts: {
      questions: content.questions.length,
      retired: pool.retired.size,
      prompts: content.prompts.length,
      cards: content.cards.length,
    },
  };
}

// NID Prelims start screen (spec §5.8): the nine types with pool counts, and the least practised one.
export function nidCatalog(ctx: Ctx) {
  const { content, db } = ctx;
  const pool = poolState(db);
  const counts = Object.fromEntries(
    (
      db
        .prepare(`SELECT a.slot, COUNT(*) AS n FROM b_attempts a JOIN sessions s ON s.id = a.session_id WHERE ${NID_SQL} GROUP BY a.slot`)
        .all() as { slot: string; n: number }[]
    ).map((r) => [r.slot, r.n]),
  );
  return {
    defaultMode: getSettings(db).lastMode,
    leastPractised: leastPractisedNidType(counts),
    types: NID_TYPES.map((t) => ({
      type: t,
      prompts: content.nidPrompts.filter((p) => p.type === t).length,
      unseen: content.nidPrompts.filter((p) => p.type === t && !pool.seen.has(p.id)).length,
      attempts: counts[t] ?? 0,
    })),
    counts: { prompts: content.nidPrompts.length, unseen: content.nidPrompts.filter((p) => !pool.seen.has(p.id)).length },
  };
}
