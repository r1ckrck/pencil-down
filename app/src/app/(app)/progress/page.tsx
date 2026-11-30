import type { Metadata } from "next";
import { Suspense } from "react";
import { ProgressView } from "@/components/progress/progress-view";
import { PageHeader } from "@/components/shell/page-header";

export const metadata: Metadata = { title: "Progress" };

async function View({ searchParams }: { searchParams: PageProps<"/progress">["searchParams"] }) {
  const exam = (await searchParams).exam === "nid" ? "nid" : "ceed";
  return <ProgressView key={exam} initialExam={exam} />;
}

export default function ProgressPage({ searchParams }: PageProps<"/progress">) {
  return (
    <>
      <PageHeader eyebrow="Progress" index="05" title="Progress" />
      <Suspense fallback={<p className="text-small text-mute">Loading…</p>}>
        <View searchParams={searchParams} />
      </Suspense>
    </>
  );
}
