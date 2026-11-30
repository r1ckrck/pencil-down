// History, dashboard aggregates (spec §5.5) and the Today summary (spec §5.1).
import type { Topic } from "../content/types";
import type { Db } from "../db/db";
import { NID_TYPES, SLOTS, TOPICS } from "../content/types";
import { cardStats, dueQueue } from "./cards";
import { dueQuestionIds } from "./errorlog";
import { CEED_SQL, NID_SQL, hasPartA } from "./kinds";
import { type Mode, isMode } from "./modes";
import { type Ctx, liveSessionId, settle } from "./session";
import { getSettings } from "./settings";
import { CUTOFF_BAND, TARGET } from "./view";

export const EXAM_DATE = "2027-01-17";
export const NID_EXAM_DATE = "2026-12-20"; // NID DAT M.Des Prelims (spec §5.8)
const DAY_MS = 86_400_000;

interface SessionLite {
  id: number;
  kind: string;
  mode: Mode;
  started_at: number;
  ended_at: number | null;
  status: string;
  a_status: string | null;
  score: number | null;
  max_score: number | null;
  config: string;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** CEED and NID are tracked apart (spec §5.8): every history and chart query names one. */
export type Exam = "ceed" | "nid";
export const isExam = (v: unknown): v is Exam => v === "ceed" || v === "nid";

function modeFilter(mode: unknown, exam: Exam = "ceed"): { sql: string; args: string[] } {
  const examSql = ` AND ${exam === "nid" ? NID_SQL : CEED_SQL}`;
  return isMode(mode) ? { sql: ` AND s.mode = ?${examSql}`, args: [mode] } : { sql: examSql, args: [] };
}

// Settles the live session first so a walked-away session shows as expired, not live.
function settleLive(ctx: Ctx) {
  const live = liveSessionId(ctx.db);
  if (live !== null) settle(ctx, live);
}

export function history(ctx: Ctx, mode?: unknown, exam: Exam = "ceed") {
  settleLive(ctx);
  const f = modeFilter(mode, exam);
  const rows = ctx.db
    .prepare(`SELECT s.* FROM sessions s WHERE 1 = 1${f.sql} ORDER BY s.started_at DESC, s.id DESC`)
    .all(...f.args) as unknown as SessionLite[];
  const stc = ctx.db.prepare("SELECT seconds_to_commit FROM b_attempts WHERE session_id = ? AND seconds_to_commit IS NOT NULL");
  return rows.map((s) => {
    const config = JSON.parse(s.config);
    const secs = (stc.all(s.id) as { seconds_to_commit: number }[]).map((r) => r.seconds_to_commit);
    return {
      id: s.id,
      kind: s.kind,
      mode: s.mode,
      startedAt: s.started_at,
      endedAt: s.ended_at,
      status: s.status,
      quit: s.status === "quit",
      score: s.score,
      maxScore: s.max_score,
      medianSecondsToCommit: median(secs),
      paperId: config.paperId ?? config.bPaperId ?? null,
      retake: !!config.retake,
      slot: config.slot ?? config.nidType ?? null,
    };
  });
}

export function dashboard(ctx: Ctx, mode?: unknown, exam: Exam = "ceed") {
  settleLive(ctx);
  const { db } = ctx;
  const f = modeFilter(mode, exam);
  const closed = `s.status != 'live'${f.sql}`;

  const mockTrend = (
    db
      .prepare(
        `SELECT s.id, s.kind, s.started_at, s.score, s.max_score, s.status FROM sessions s
         WHERE s.kind IN ('mock', 'full', 'past-paper') AND s.score IS NOT NULL AND ${closed} ORDER BY s.started_at`,
      )
      .all(...f.args) as { id: number; kind: string; started_at: number; score: number; max_score: number; status: string }[]
  ).map((r) => ({ id: r.id, kind: r.kind, at: r.started_at, score: r.score, maxScore: r.max_score, quit: r.status === "quit" }));

  const resp = db
    .prepare(
      `SELECT r.topic, r.outcome, r.marks, r.forced_skip, r.format, s.config FROM a_responses r
       JOIN sessions s ON s.id = r.session_id WHERE r.outcome IS NOT NULL${f.sql}`,
    )
    .all(...f.args) as { topic: Topic; outcome: string; marks: number; forced_skip: number; format: "NAT" | "MSQ" | "MCQ"; config: string }[];
  const byTopic = Object.fromEntries(TOPICS.map((t) => [t, { answered: 0, correct: 0, total: 0, accuracy: null as number | null }]));
  let lostToWrong = 0;
  let leftBySkipping = 0;
  let forced = 0;
  for (const r of resp) {
    if (r.outcome === "dropped" || r.outcome === "unscored") continue;
    const t = byTopic[r.topic];
    t.total++;
    if (r.outcome !== "blank") t.answered++;
    if (r.outcome === "correct") t.correct++;
    if (r.marks < 0) lostToWrong -= r.marks;
    if (r.outcome === "blank") leftBySkipping += JSON.parse(r.config).scheme[r.format].correct;
    if (r.forced_skip) forced++;
  }
  for (const t of Object.values(byTopic)) t.accuracy = t.answered ? t.correct / t.answered : null;

  const retired = (db.prepare("SELECT retired_at FROM mastery WHERE retired_at IS NOT NULL ORDER BY retired_at").all() as {
    retired_at: number;
  }[]).map((r, i) => ({ at: r.retired_at, total: i + 1 }));

  const atts = db
    .prepare(
      `SELECT a.id, a.slot, a.seconds_to_commit, a.idea_count, a.rereads, a.session_id, s.started_at FROM b_attempts a
       JOIN sessions s ON s.id = a.session_id WHERE a.status = 'committed' AND ${closed} ORDER BY s.started_at`,
    )
    .all(...f.args) as {
    id: number;
    slot: string;
    seconds_to_commit: number;
    idea_count: number;
    rereads: number;
    session_id: number;
    started_at: number;
  }[];
  const perSlot = Object.fromEntries(
    (exam === "nid" ? NID_TYPES : SLOTS).map((slot) => {
      const xs = atts.filter((a) => a.slot === slot).map((a) => a.seconds_to_commit);
      return [slot, { attempts: xs.length, medianSecondsToCommit: median(xs) }];
    }),
  );
  const rateStmt = db.prepare("SELECT AVG(value) AS avg FROM b_self_ratings WHERE attempt_id = ?");
  const attemptsSeries = atts.map((a) => {
    const r = rateStmt.get(a.id) as { avg: number | null };
    return {
      attemptId: a.id,
      sessionId: a.session_id,
      at: a.started_at,
      slot: a.slot,
      secondsToCommit: a.seconds_to_commit,
      ideas: a.idea_count,
      rereads: a.rereads,
      selfRating: r.avg,
    };
  });

  return {
    serverNow: ctx.now(),
    mode: isMode(mode) ? mode : null,
    exam,
    partA: {
      band: CUTOFF_BAND,
      target: TARGET,
      mockTrend,
      accuracyByTopic: byTopic,
      forcedSkipRate: resp.length ? forced / resp.length : null,
      lostToWrong,
      leftBySkipping,
      retiredOverTime: retired,
    },
    partB: { perSlot, attempts: attemptsSeries, endings: questionEndings(db, closed, f.args) },
    cards: cardStats(ctx),
  };
}

// How self-paced Part B questions ended: skipped and never finished, or closed by the clock.
function questionEndings(db: Db, closed: string, args: (string | number)[]) {
  const rows = db
    .prepare(
      `SELECT a.progress, COUNT(*) AS n FROM b_attempts a JOIN sessions s ON s.id = a.session_id
       WHERE json_extract(s.config, '$.partB') IS NOT NULL AND a.progress != 'unseen' AND ${closed} GROUP BY a.progress`,
    )
    .all(...args) as { progress: string; n: number }[];
  const n = (p: string) => rows.find((r) => r.progress === p)?.n ?? 0;
  return { questions: rows.reduce((t, r) => t + r.n, 0), skipped: n("skipped"), outOfTime: n("out") };
}

export function daysToExam(now: number, date = EXAM_DATE): number {
  const exam = new Date(`${date}T00:00:00`).getTime();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((exam - today.getTime()) / DAY_MS));
}

// ---------- Habits (Today tracker) ----------

// Days are counted in IST (UTC+5:30, no DST) so the tracker matches her calendar wherever the server runs.
const IST_OFFSET_MS = 330 * 60_000;
export const istDay = (t: number) => Math.floor((t + IST_OFFSET_MS) / DAY_MS);
const istDate = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export type HabitKey = "partA" | "partB" | "cards";
export const HABITS: { key: HabitKey; label: string }[] = [
  { key: "partA", label: "CEED Part A" },
  { key: "partB", label: "CEED Part B" },
  { key: "cards", label: "Flashcards" },
];

/**
 * Positive-reinforcement tracker: one row per habit, one column per day (last 7, oldest first).
 * A day counts when she did the thing at all: answered a Part A question, committed a Part B idea, reviewed a card.
 * Streak = consecutive days with at least one habit, ending today (or yesterday while today is still open).
 */
export function habits(ctx: Ctx, days = 7) {
  const now = ctx.now();
  const todayIdx = istDay(now);
  const since = (todayIdx - 120) * DAY_MS - IST_OFFSET_MS;
  const db = ctx.db;
  const done: Record<HabitKey, Set<number>> = { partA: new Set(), partB: new Set(), cards: new Set() };

  for (const r of db
    .prepare(
      `SELECT s.started_at AS at FROM sessions s
       WHERE s.started_at >= ? AND EXISTS (SELECT 1 FROM a_responses r WHERE r.session_id = s.id AND r.answer IS NOT NULL)`,
    )
    .all(since) as { at: number }[])
    done.partA.add(istDay(r.at));
  for (const r of db
    .prepare(
      `SELECT a.committed_at AS at FROM b_attempts a JOIN sessions s ON s.id = a.session_id
       WHERE a.status = 'committed' AND a.committed_at >= ? AND ${CEED_SQL}`,
    )
    .all(since) as { at: number }[])
    done.partB.add(istDay(r.at));
  for (const r of db.prepare("SELECT at FROM card_review_log WHERE at >= ?").all(since) as { at: number }[])
    done.cards.add(istDay(r.at));

  const any = (d: number) => HABITS.some((h) => done[h.key].has(d));
  let streak = 0;
  for (let d = any(todayIdx) ? todayIdx : todayIdx - 1; any(d); d--) streak++;

  const cols = Array.from({ length: days }, (_, i) => todayIdx - days + 1 + i);
  return {
    days: cols.map((d) => ({ date: istDate(d), isToday: d === todayIdx })),
    rows: HABITS.map((h) => ({ key: h.key, label: h.label, done: cols.map((d) => done[h.key].has(d)) })),
    doneToday: HABITS.filter((h) => done[h.key].has(todayIdx)).length,
    streak,
  };
}

export function today(ctx: Ctx) {
  settleLive(ctx);
  const now = ctx.now();
  const live = liveSessionId(ctx.db);
  const liveRow = live === null ? null : (ctx.db.prepare("SELECT id, kind, ends_at FROM sessions WHERE id = ?").get(live) as {
    id: number;
    kind: string;
    ends_at: number;
  });
  const dash = dashboard(ctx);

  // Suggested next: weakest Part A topic (lowest accuracy; unpractised first) and least-practised slot.
  const topics = Object.entries(dash.partA.accuracyByTopic) as [Topic, { answered: number; accuracy: number | null }][];
  const weakest = topics.reduce((a, b) => ((b[1].accuracy ?? -1) < (a[1].accuracy ?? -1) ? b : a))[0];
  const slot = SLOTS.reduce((a, b) => (dash.partB.perSlot[b].attempts < dash.partB.perSlot[a].attempts ? b : a));

  const weekAgo = now - 7 * DAY_MS;
  const recent = history(ctx).filter((h) => h.startedAt >= weekAgo);
  const lastA = recent.find((h) => hasPartA(h.kind as never) && h.score !== null && h.kind !== "drill");
  const recentStc = dash.partB.attempts.filter((a) => a.at >= weekAgo).map((a) => a.secondsToCommit);

  // Same prompt re-attempt surfaces 10–14 days after the last attempt (spec §5.3 journal).
  const reattempt = ctx.db
    .prepare(
      `SELECT a.prompt_id, MAX(s.started_at) AS last FROM b_attempts a JOIN sessions s ON s.id = a.session_id
       WHERE a.status = 'committed' AND ${CEED_SQL} GROUP BY a.prompt_id HAVING last BETWEEN ? AND ?`,
    )
    .all(now - 14 * DAY_MS, now - 10 * DAY_MS) as { prompt_id: string; last: number }[];

  return {
    serverNow: now,
    examDate: EXAM_DATE,
    daysToExam: daysToExam(now),
    liveSession: liveRow ? { id: liveRow.id, kind: liveRow.kind, endsAt: liveRow.ends_at } : null,
    defaultMode: getSettings(ctx.db).lastMode,
    suggested: { partATopic: weakest, partBSlot: slot },
    last7Days: {
      sessions: recent.length,
      lastPartAScore: lastA ? { kind: lastA.kind, score: lastA.score, maxScore: lastA.maxScore, sessionId: lastA.id } : null,
      band: CUTOFF_BAND,
      medianSecondsToCommit: median(recentStc),
    },
    cardsDue: dueQueue(ctx).dueCount,
    revisitDue: dueQuestionIds(ctx.db, now).length,
    reattemptPromptIds: reattempt.map((r) => r.prompt_id),
    habits: habits(ctx),
  };
}
