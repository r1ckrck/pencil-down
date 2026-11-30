import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// NID Prelims section (spec §5.8): its own nav entry, hub, live screen, results and Progress view,
// and nothing of it shows under CEED.

async function clearLive(request: APIRequestContext) {
  const { live } = await (await request.get("/api/sessions/live")).json();
  if (live) await request.post(`/api/sessions/${live.session.id}/quit`);
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test.beforeEach(async ({ request }) => {
  await clearLive(request);
});

test("nav: CEED Part A, CEED Part B and NID", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation").first();
  // Rail labels on laptop, short tab labels on phone.
  for (const name of [/CEED (Part )?A/, /CEED (Part )?B/, /NID/]) await expect(nav.getByRole("link", { name }).first()).toBeAttached();
  await page.goto("/nid");
  await expect(page.getByRole("heading", { name: "NID Prelims" })).toBeVisible();
  await expect(page.getByText("Days to the NID Prelims")).toBeVisible();
});

test("NID question end to end, tracked under NID only", async ({ page, request }) => {
  const errors = trackErrors(page);
  await page.goto("/nid");
  await page.getByRole("radiogroup", { name: "Question type" }).getByRole("radio", { name: /^Redesign for a user/ }).click();
  await page.getByRole("button", { name: "Start question" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Easy" }).click();
  await dialog.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/nid\/\d+$/);
  const id = Number(page.url().split("/").pop());

  // Read → Ideas (NID instructions) → Commit → Draw; NID bar names.
  await expect(page.getByTestId("phase-name")).toHaveText("Read");
  await expect(page.getByText(/NID question · Redesign for a user/)).toBeVisible();
  const bar = page.getByTestId("step-bar");
  for (const name of ["Read", "Ideas", "Commit", "Draw", "Buffer"]) await expect(bar.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Got it · start ideas" }).click();
  await expect(page.getByTestId("ideas-pane")).toContainText("Mark every sub-part and any word limit");
  await page.getByRole("button", { name: "I've picked one" }).click();
  await page.getByRole("button", { name: "Commit · start drawing" }).click();
  await expect(page.getByTestId("phase-name")).toHaveText("Draw");
  await page.getByRole("button", { name: "Pencil down · debrief" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "End and debrief" }).click();
  await expect(page.getByRole("heading", { name: "Debrief" })).toBeVisible();

  await page.getByRole("link", { name: /See the summary/ }).click();
  await page.waitForURL(`**/nid/results/${id}`);
  await expect(page.getByText("Seconds to commit")).toBeVisible();

  // Tracked under NID, absent from CEED.
  const nidHistory = await (await request.get("/api/progress/history?exam=nid")).json();
  expect(nidHistory.sessions.map((s: { id: number }) => s.id)).toContain(id);
  const ceedHistory = await (await request.get("/api/progress/history")).json();
  expect(ceedHistory.sessions.map((s: { id: number }) => s.id)).not.toContain(id);

  await page.goto("/progress");
  await expect(page.getByTestId("history").or(page.getByText("No sessions"))).toBeVisible();
  await expect(page.locator(`a[href="/nid/results/${id}"]`)).toHaveCount(0);
  await page.getByRole("radiogroup", { name: "Exam" }).getByRole("radio", { name: "NID" }).click();
  await expect(page.locator(`a[href="/nid/results/${id}"]`)).toHaveCount(1);
  await expect(page.getByRole("radiogroup", { name: "Filter by part" })).toHaveCount(0);
  await expect(page.getByText("NID questions")).toBeVisible();

  // A CEED results URL for an NID session lands on the NID page.
  await page.goto(`/part-b/results/${id}`);
  await page.waitForURL(`**/nid/results/${id}`);
  expect(errors).toEqual([]);
});

test("NID paper: read-all, six questions, palette", async ({ page, request }) => {
  const r = await request.post("/api/sessions", { data: { kind: "nid-paper", mode: "hard" } });
  expect(r.ok()).toBeTruthy();
  const s = await r.json();
  expect(s.partB.attempts).toHaveLength(6);
  expect(new Set(s.partB.attempts.map((a: { slot: string }) => a.slot)).size).toBe(6);
  await page.goto(`/nid/${s.session.id}`);
  await expect(page.getByTestId("phase-name")).toHaveText("Read-all");
  await expect(page.getByTestId("prompt")).toHaveCount(6);
  await page.getByRole("button", { name: "Start Q1" }).click();
  await expect(page.getByText(/NID paper · Q1 of 6/)).toBeVisible();
  await expect(page.getByTestId("b-palette").getByRole("button", { name: /^Question \d,/ })).toHaveCount(6);
  await request.post(`/api/sessions/${s.session.id}/quit`);
});
