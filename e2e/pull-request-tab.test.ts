import type { Locator, Page } from "@playwright/test";

import { pullReview } from "../test/pull-reviews";
import { writeFile } from "../test/repository";
import { commitTwice, committedBars, sidebarTab } from "./commits";
import { expect, test } from "./fixtures";
import { hunkBar } from "./keyboard";
import { box, dragBy, line, openFile } from "./panel";
import { changeA } from "./review";
import {
  answerGitHub,
  buttonIn,
  onLine,
  openedBy,
  pullIn,
  pullPage,
  pullRequest,
  sectionOf,
  showPull,
  standingAt,
  threadBy,
  threadOf,
  threadRow,
  pullTab,
} from "./threads";

const minute = 60 * 1000;

const long =
  "Count requests in a sliding window, rather than in fixed ones, which let twice as many by";

test("the Pull request tab, and the bar under the diff, are there before the pull request is read, and say it's being read, and nothing moves once it is", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(4) }]);
  const answer = github.holdRead();

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const listed = await showPull(page);
  const reading = await box(standingAt(page, "Reading #12…"));
  const shown = await box(line(page, "BRAVO"));

  await expect(listed).toHaveText("#12Reading #12…");

  answer();

  const standing = standingAt(page, "#12, 1 unresolved");

  await expect(standing).toBeVisible();
  await expect(threadRow(page, "grace")).toBeVisible();

  const { x, y, height } = await box(standing);

  expect({ x, y, height }).toStrictEqual({ x: reading.x, y: reading.y, height: reading.height });
  expect(await box(line(page, "BRAVO"))).toStrictEqual(shown);
});

test("P shows the Pull request tab, with focus in its bar, and later where it last was there, and the tab is kept, with what's collapsed in it, as Paseo reloads", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await page.keyboard.press("p");

  const bar = buttonIn(pullIn(page), "#12 Fix the login");
  const heading = sectionOf(page, "UNRESOLVED (1)");

  await expect(bar).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowLeft");

  await expect(heading).toBeFocused();
  await expect(heading).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("f");

  await expect(pullIn(page)).toHaveCount(0);

  await page.keyboard.press("p");

  await expect(heading).toBeFocused();

  await page.reload();

  await expect(pullTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(heading).toHaveAttribute("aria-expanded", "false");
});

test("the tab's bar has the pull request's title, whole once the pointer rests on it, opens it on GitHub, and selects all of the branch's changes as it's pressed", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);

  const pull = await answerGitHub(page, [], { ...pullRequest, branch: "fix-login" });

  pull.read = { title: long };
  await app.openPanel();

  const listed = await showPull(page);
  const bar = buttonIn(listed, `#12 ${long}`);

  await bar.hover();

  await expect(page.getByRole("tooltip")).toHaveText(`#12 ${long}`);
  await expect(listed).toContainText("No review threads yet");

  await bar.click();

  await expect(committedBars(page).first()).toBeVisible();
  await expect(pullIn(page)).toBeVisible();
  expect(
    await openedBy(page, async () => {
      await page.keyboard.press("o");
    }),
  ).toBe(pullPage);
});

// What the page has of an element whose text may be cut short.
interface Cut {
  scrollWidth: number;
  clientWidth: number;
}

// Whether the text's cut short, for want of room.
async function isCut(text: Locator): Promise<boolean> {
  const cut = await text.evaluate(({ scrollWidth, clientWidth }: Cut) => scrollWidth > clientWidth);

  return cut;
}

test("Commits and Files show whole beside the pull request's number, how many threads wait for the viewer, and Commits's dot, and where there's no room, are cut short rather than those, as is what sends the threads", async ({
  app,
  page,
  repository,
}) => {
  commitTwice(repository);
  writeFile(repository, "b.txt", "b\n");

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(3) }], {
    ...pullRequest,
    branch: "fix-login",
  });

  github.read = { isOwn: true };
  await app.openPanel();

  const listed = await showPull(page);

  await buttonIn(listed, "#12 Fix the login").click();

  const tab = page.getByRole("tab", { name: "Pull request #12, 1 waiting for you", exact: true });

  const names = [
    sidebarTab(page, "Commits").getByText("Commits", { exact: true }),
    sidebarTab(page, "Files").getByText("Files", { exact: true }),
    tab.getByText("#12", { exact: true }),
    tab.getByText("1", { exact: true }),
  ];

  await expect(sidebarTab(page, "Commits")).toHaveAccessibleName("Commits, uncommitted changes");
  expect(await Promise.all(names.map(isCut))).toStrictEqual([false, false, false, false]);

  const separator = page.getByRole("separator", { name: "File list width" });

  await dragBy(page, separator, -1000);

  await expect(separator).toHaveAttribute("aria-valuenow", "160");
  expect(await Promise.all(names.map(isCut))).toStrictEqual([true, true, false, false]);

  const diff = await box(committedBars(page).first());

  const ends = await Promise.all(
    [tab, buttonIn(listed, "Send 1 to agent")].map(async (each) => {
      const { x, width } = await box(each);

      return x + width;
    }),
  );

  expect(Math.max(...ends)).toBeLessThanOrEqual(diff.x);
});

test("the pull request's tab says what its number's short for, after its key, once the pointer rests on it", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(4) }]);

  github.read = { isOwn: true };
  await app.openPanel();

  await expect(pullTab(page)).toHaveText("#121");

  await pullTab(page).hover();

  await expect(page.getByRole("tooltip")).toHaveText("P · Pull request #12, 1 waiting for you");
});

test("Files shows in the Pull request tab's place once the branch no longer has a pull request", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await showPull(page);
  github.give(null);

  await expect(pullTab(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(sidebarTab(page, "Files")).toHaveAttribute("aria-selected", "true");
  await expect(line(page, "BRAVO")).toBeVisible();
});

test("each reviewer has a row in the tab, by their last review that says something, those requesting changes first, whose message shows as text, and as Markdown once it's unfolded", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, []);
  const now = Date.now();

  github.read = {
    reviews: [
      pullReview({ submitted: now - 130 * minute, body: "Not **yet**.\n\n- Count\n- again" }),
      pullReview({ id: "r2", verdict: "commented", submitted: now - 90 * minute, body: "Hm" }),
      pullReview({ id: "r3", author: "linus", verdict: "approved", submitted: now, body: "" }),
      pullReview({
        id: "r4",
        author: "ada",
        verdict: "dismissed",
        submitted: now - 5 * minute,
        body: "",
      }),
      pullReview({ id: "r5", author: "ken", verdict: "commented", submitted: now, body: "" }),
    ],
  };
  await app.openPanel();

  const listed = await showPull(page);
  const rows = listed.getByRole("list", { name: "REVIEWS (3)" }).getByRole("listitem");

  await expect(rows).toHaveText([
    /^grace\s*requested changes · 2h ago\s*Not yet\. Count again/u,
    /^linus\s*approved · just now/u,
    /^Your\s*review was dismissed · 5m ago/u,
  ]);

  const row = buttonIn(rows.first(), "grace requested changes: Not yet. Count again");

  await row.click();

  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expect(rows.first().getByText("yet", { exact: true })).toBeVisible();

  await page.keyboard.press("ArrowLeft");

  await expect(row).toHaveAttribute("aria-expanded", "false");
  await expect(rows.first().getByText("yet", { exact: true })).toHaveCount(0);
});

// Expects the bar under the diff to say that the pull request stands so, once Paseo reloads.
async function expectStanding(page: Page, said: string): Promise<void> {
  await page.reload();
  await expect(standingAt(page, said)).toBeVisible();
}

test("the bar under the diff says what the pull request stands at, which of the unresolved threads has focus, and the viewer's own verdict, and shows the tab once pressed", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onLine(4) },
  ]);

  github.read = { isOwn: true, isDraft: true, reviews: [pullReview()] };
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  const standing = "#12, Draft, 2 waiting for you, grace requested changes";

  await expect(standingAt(page, standing)).toHaveText(
    "#12 · Draft · 2 waiting for you · grace requested changes",
  );

  await hunkBar(page, "a.txt").focus();
  await page.keyboard.press("t");
  await page.keyboard.press("t");

  await expect(threadOf(page, "linus")).toBeFocused();
  await expect(page.getByText("2 of 2 unresolved", { exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await standingAt(page, standing).click();

  await expect(pullIn(page)).toBeVisible();

  github.read = {
    reviews: [
      pullReview({ author: "ada", verdict: "approved", submitted: Date.now() - 5 * minute }),
      pullReview({ id: "r2", author: "grace", verdict: "approved" }),
      pullReview({ id: "r3", author: "bob", verdict: "approved" }),
    ],
  };
  github.threads = github.threads.map((thread) => ({ ...thread, isResolved: true }));
  await expectStanding(page, "#12, All 2 threads resolved, grace and bob approved, You approved");
  await expect(page.getByText("You approved · 5m ago", { exact: false })).toBeVisible();

  github.read = {};
  github.threads = [];
  await expectStanding(page, "#12");
});
