"use client";

import { ArrowRight } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import { sessionHref, resultsHref } from "@/components/part-b/api";
import { Section } from "@/components/part-b/hub";
import { BStartDialog } from "@/components/part-b/start-dialog";
import { KIND_NAME, NID_TYPE_NAME, mmss } from "@/components/part-b/types";
import { Button, buttonClasses } from "@/components/ui/button";
import { Stat } from "@/components/ui/stat";
import type { NidType } from "@/content/types";
import type { Mode, Switches } from "@/engine/modes";
import { cn } from "@/lib/cn";

export type NidHubData = {
  daysToExam: number;
  defaultMode: Mode;
  custom: Switches;
  live: { id: number; kind: string } | null;
  leastPractised: NidType;
  types: { type: NidType; prompts: number; unseen: number; attempts: number }[];
  recent: { id: number; kind: string; startedAt: number; status: string; medianSecondsToCommit: number | null; slot: string | null }[];
};

/** What each type asks, in one line (spec §5.8; research report "Recurring question types"). */
const TYPE_ASKS: Record<NidType, string> = {
  redesign: "Redesign a product or space for a user, or for several settings; label what changed.",
  sequence: "Tell a process or story in 3–5 frames, in order.",
  poster: "A poster or a set of social posts: one idea, a headline, short copy.",
  symbols: "A set of 4–6 small marks: symbols, emojis, expressions or signs that read at a glance.",
  "problem-solution": "List problems in a situation, pick one, draw the fix.",
  observation: "Draw a hand, object or scene from memory, often with a caption or a short note.",
  story: "Write a short story or dialogue and illustrate its key scene.",
  "alternative-uses": "Many new uses for an object or material, each sketched and named.",
  screens: "Screens or layouts for a digital product: wireframes in order.",
};

const SCRIPT = "Read 0–2 · Ideas 2–9 · Commit by 10 · Draw 10–26 · Buffer 26–28";
const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export function NidHub({ data }: { data: NidHubData }) {
  const [type, setType] = useState<NidType | "least">("least");
  const locked = data.live !== null;
  const start = { defaultMode: data.defaultMode, custom: data.custom };
  const chosen = type === "least" ? data.leastPractised : type;

  const chip = (selected: boolean) =>
    cn(
      "inline-flex min-h-touch min-w-touch items-center justify-center gap-2 rounded-sm border px-3 text-small font-medium",
      "transition-colors duration-(--dur-fast) ease-measured disabled:opacity-40",
      selected ? "border-fg bg-fg text-on-fg" : "border-hairline text-fg hover:border-fg",
    );

  return (
    <div className="flex flex-col">
      {data.live && (
        <div className="mb-8 flex flex-col gap-4 rounded-lg border border-fg p-4 sm:flex-row sm:items-center sm:justify-between md:p-6">
          <div>
            <p className="text-body font-medium text-fg">A {(KIND_NAME[data.live.kind] ?? "session").toLowerCase()} is running.</p>
            <p className="text-small text-mute">The clock has not stopped. New sessions wait until it ends.</p>
          </div>
          <Link href={sessionHref(data.live.id, data.live.kind)} className={buttonClasses({ variant: "primary", size: "lg" })}>
            Return to session
            <ArrowRight weight="bold" aria-hidden />
          </Link>
        </div>
      )}

      <div className="mb-8">
        <Stat
          label="Days to the NID Prelims"
          value={data.daysToExam}
          unit="Sun 20 Dec 2026"
          size="lg"
          accent
          note="One subjective paper: about 6 questions with sub-parts, 3 hours, 100 marks. Prelims shortlists for Mains."
        />
      </div>

      <Section index="01" title="Full paper" note="The real 3 hours. Six questions of six different types, one per screen.">
        <p className="font-mono text-caption text-mute">read-all 6 · 6 × 28 per question · 6 spare</p>
        <BStartDialog
          title="NID Prelims paper"
          summary="180 min · read-all 6 · six questions × 28 · 6 spare"
          request={{ kind: "nid-paper" }}
          trigger={
            <Button variant={locked ? "quiet" : "primary"} size="lg" disabled={locked} className="self-start">
              Start paper
            </Button>
          }
          {...start}
        />
      </Section>

      <Section index="02" title="One question" note="28 minutes on one question type.">
        <div role="radiogroup" aria-label="Question type" className="flex flex-wrap gap-2">
          <button type="button" role="radio" aria-checked={type === "least"} className={chip(type === "least")} onClick={() => setType("least")}>
            Least practised
            <span className="font-mono text-label opacity-70">{NID_TYPE_NAME[data.leastPractised]}</span>
          </button>
          {data.types.map((t) => (
            <button
              key={t.type}
              type="button"
              role="radio"
              aria-checked={type === t.type}
              disabled={t.prompts === 0}
              className={chip(type === t.type)}
              onClick={() => setType(t.type)}
            >
              {NID_TYPE_NAME[t.type]}
              <span className="font-mono text-label opacity-70">{t.unseen}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-lead text-fg">{TYPE_ASKS[chosen]}</p>
          <p className="font-mono text-caption text-mute">{SCRIPT}</p>
        </div>
        <BStartDialog
          title={`Question · ${NID_TYPE_NAME[chosen]}`}
          summary={`28 min · ${SCRIPT}`}
          request={type === "least" ? { kind: "nid-drill" } : { kind: "nid-drill", nidType: type }}
          trigger={
            <Button variant={locked ? "quiet" : "primary"} size="lg" disabled={locked} className="self-start">
              Start question
            </Button>
          }
          {...start}
        />
      </Section>

      <Section index="03" title="Recent" note="Your NID sessions. Progress → NID has the trends.">
        {data.recent.length === 0 ? (
          <p className="text-small text-mute">No NID sessions yet. Start with one question.</p>
        ) : (
          <ul className="flex flex-col" data-testid="nid-recent">
            {data.recent.map((r) => (
              <li key={r.id}>
                <Link
                  href={r.status === "live" ? sessionHref(r.id, r.kind) : resultsHref(r.id, r.kind)}
                  className="flex min-h-touch items-center justify-between gap-4 border-b border-hairline py-3 hover:bg-tint"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="text-body text-fg">
                      {KIND_NAME[r.kind]}
                      {r.kind === "nid-drill" && r.slot ? ` · ${NID_TYPE_NAME[r.slot as NidType] ?? r.slot}` : ""}
                    </span>
                    <span className="text-caption text-mute">
                      {dateFmt.format(new Date(r.startedAt))}
                      {r.status === "quit" ? " · quit" : r.status === "live" ? " · running" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-caption text-mute">
                    {r.medianSecondsToCommit !== null ? `${mmss(r.medianSecondsToCommit)} to commit` : "no commit"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section index="04" title="The question types" note="What NID has asked, 2016–2026.">
        <dl className="flex flex-col">
          {data.types.map((t) => (
            <div key={t.type} className="grid gap-1 border-b border-hairline py-3 last:border-b-0 sm:grid-cols-[220px_1fr] sm:gap-4">
              <dt className="text-body font-medium text-fg">{NID_TYPE_NAME[t.type]}</dt>
              <dd className="text-small text-mute">
                {TYPE_ASKS[t.type]} <span className="font-mono text-caption">{t.prompts} prompts · {t.attempts} tried</span>
              </dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
