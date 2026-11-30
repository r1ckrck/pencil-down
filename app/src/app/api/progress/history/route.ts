import type { NextRequest } from "next/server";
import { history, isExam } from "@/engine/progress";
import { getCtx, handle } from "@/server/api";

export const GET = (req: NextRequest) =>
  handle(() => {
    const q = req.nextUrl.searchParams;
    const exam = q.get("exam");
    return { sessions: history(getCtx(), q.get("mode") ?? undefined, isExam(exam) ? exam : "ceed") };
  });
