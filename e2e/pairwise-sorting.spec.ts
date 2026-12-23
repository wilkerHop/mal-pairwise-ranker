import { expect, test } from "@playwright/test";

test("full pairwise sorting loop with keyboard shortcuts, undo, reload persistence, and isolated collection rankings", async ({
  page,
}) => {
  const seedRes = await page.request.post("/api/test/seed", {
    data: { malUserId: 999003, malUsername: "e2e_sorter" },
  });
  test.skip(seedRes.status() === 404, "Test auth seed endpoint is disabled outside E2E DB mode");
  expect(seedRes.ok()).toBe(true);

  // Create two overlapping collections containing the exact same 3 score-8 anime:
  // Steins;Gate, Cowboy Bebop, Psycho-Pass (3 total pairs each)
  const colARes = await page.request.post("/api/collections", {
    data: {
      filters: { scores: [8] },
    },
  });
  expect(colARes.ok()).toBe(true);
  const colA = (await colARes.json()) as { id: string; name: string };
  expect(colA.name).toBe("Rated 8");

  const colBRes = await page.request.post("/api/collections", {
    data: {
      filters: { scores: [8] },
    },
  });
  expect(colBRes.ok()).toBe(true);
  const colB = (await colBRes.json()) as { id: string; name: string };
  expect(colB.name).toBe("Rated 8");

  // 1. Open Collection A sorting arena
  await page.goto(`/collections/${colA.id}/sort`);
  await expect(page.getByTestId("pairwise-arena")).toBeVisible();
  await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");

  // Verify required card metadata (EN title, JP title, released season, relation description)
  await expect(page.getByTestId("card-left-title-en")).not.toBeEmpty();
  await expect(page.getByTestId("card-left-title-ja")).not.toBeEmpty();
  await expect(page.getByTestId("card-left-season")).toContainText(/\b(Winter|Spring|Summer|Fall) \d{4}\b/);
  await expect(page.getByTestId("card-left-relation")).not.toBeEmpty();

  // 2. Test keyboard shortcut ArrowLeft + Undo with Z
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("progress-text")).toHaveText("1 / 3 pairs completed");

  await page.keyboard.press("z");
  await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");

  // 3. Complete Collection A so Steins;Gate wins every matchup it appears in
  // First step: pick deterministically, then reload to verify persistence!
  const pickStep = async (preferSteins: boolean, expectedCompletedAfter: number) => {
    const leftTitle = await page.getByTestId("card-left").getAttribute("data-anime-title");
    const rightTitle = await page.getByTestId("card-right").getAttribute("data-anime-title");

    let pickSide: "left" | "right" = "left";
    if (preferSteins) {
      if (leftTitle === "Steins;Gate") pickSide = "left";
      else if (rightTitle === "Steins;Gate") pickSide = "right";
      else pickSide = "left";
    } else {
      if (leftTitle === "Steins;Gate") pickSide = "right";
      else if (rightTitle === "Steins;Gate") pickSide = "left";
      else pickSide = "left";
    }

    if (pickSide === "left") {
      await page.getByTestId("card-left").click();
    } else {
      await page.keyboard.press("ArrowRight");
    }

    await expect(page.getByTestId("progress-text")).toHaveText(
      `${expectedCompletedAfter} / 3 pairs completed`
    );
  };

  await pickStep(true, 1);
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-sync-state", "saved");

  // Reload page mid-session and confirm progress persists cleanly
  await page.reload();
  await expect(page.getByTestId("progress-text")).toHaveText("1 / 3 pairs completed");

  await pickStep(true, 2);
  await pickStep(true, 3);

  await expect(page.getByTestId("sorting-complete")).toBeVisible();
  // Verify Undo Last Choice works from the completion screen too
  await expect(page.getByTestId("complete-undo-button")).toBeVisible();
  await page.getByTestId("complete-undo-button").click();
  await expect(page.getByTestId("progress-text")).toHaveText("2 / 3 pairs completed");
  await pickStep(true, 3);

  await expect(page.getByTestId("sorting-complete")).toBeVisible();
  await page.getByRole("button", { name: /View Full Ranked List/i }).click();
  await expect(page).toHaveURL(new RegExp(`/collections/${colA.id}$`));

  // Assert Steins;Gate is #1 in Collection A with 2W – 0L
  await expect(page.getByTestId("ranked-item-1")).toHaveAttribute(
    "data-anime-title",
    "Steins;Gate"
  );
  await expect(page.getByTestId("ranked-record-1")).toHaveText("2W – 0L");

  // 4. Open Collection B — must still be 0 / 3 pairs (untouched by Collection A!)
  await page.goto(`/collections/${colB.id}/sort`);
  await expect(page.getByTestId("progress-text")).toHaveText("0 / 3 pairs completed");

  // Complete Collection B so Steins;Gate LOSES every matchup it appears in
  await pickStep(false, 1);
  await pickStep(false, 2);
  await pickStep(false, 3);

  await expect(page.getByTestId("sorting-complete")).toBeVisible();
  await page.getByRole("button", { name: /View Full Ranked List/i }).click();

  // Assert Steins;Gate is #3 in Collection B with 0W – 2L
  await expect(page.getByTestId("ranked-item-3")).toHaveAttribute(
    "data-anime-title",
    "Steins;Gate"
  );
  await expect(page.getByTestId("ranked-record-3")).toHaveText("0W – 2L");

  // 5. Re-open Collection A ranked list — Steins;Gate MUST STILL be #1 (2W – 0L)!
  await page.goto(`/collections/${colA.id}`);
  await expect(page.getByTestId("ranked-item-1")).toHaveAttribute(
    "data-anime-title",
    "Steins;Gate"
  );
  await expect(page.getByTestId("ranked-record-1")).toHaveText("2W – 0L");
});
