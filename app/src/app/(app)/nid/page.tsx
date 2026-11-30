import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { NidHub } from "@/components/nid/hub";
import { PageHeader } from "@/components/shell/page-header";
import { nidCatalog } from "@/engine/catalog";
import { NID_EXAM_DATE, daysToExam, history } from "@/engine/progress";
import { liveSessionId } from "@/engine/session";
import { getSettings } from "@/engine/settings";
import { getCtx } from "@/server/api";

export const metadata: Metadata = { title: "NID Prelims" };

async function Hub() {
  await connection();
  const ctx = getCtx();
  const cat = nidCatalog(ctx);
  const recent = history(ctx, undefined, "nid").slice(0, 6);
  const liveId = liveSessionId(ctx.db);
  const liveRow = liveId === null ? null : (ctx.db.prepare("SELECT id, kind FROM sessions WHERE id = ?").get(liveId) as { id: number; kind: string });
  return (
    <NidHub
      data={{
        daysToExam: daysToExam(ctx.now(), NID_EXAM_DATE),
        defaultMode: cat.defaultMode,
        custom: getSettings(ctx.db).custom,
        live: liveRow,
        leastPractised: cat.leastPractised,
        types: cat.types,
        recent: recent.map((r) => ({
          id: r.id,
          kind: r.kind,
          startedAt: r.startedAt,
          status: r.status,
          medianSecondsToCommit: r.medianSecondsToCommit,
          slot: r.slot,
        })),
      }}
    />
  );
}

export default function NidPage() {
  return (
    <>
      <PageHeader eyebrow="NID" index="03" title="NID Prelims">
        One subjective paper, done on paper. Read the sub-parts, decide fast, commit, then draw and write.
      </PageHeader>
      <Suspense fallback={<p className="font-mono text-label uppercase text-mute">Loading</p>}>
        <Hub />
      </Suspense>
    </>
  );
}
