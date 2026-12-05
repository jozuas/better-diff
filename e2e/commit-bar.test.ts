import type { Locator } from "@playwright/test";

import { commit, remoteBranch, startOn } from "../test/commits";
import { runGit, writeFile } from "../test/repository";
import { branchOff, commitBar, commitFile, commitRow, fact, shortOf, showTab } from "./commits";
import { expect, test } from "./fixtures";
import { box, line } from "./panel";

test.use({ locale: "en-GB", timezoneId: "UTC" });

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  ownerDocument: {
    defaultView: {
      getComputedStyle: (element: Styled) => { color: string; fontFamily: string };
    };
  };
}

async function styleOf(locator: Locator): Promise<{ color: string; fontFamily: string }> {
  const style = await locator.evaluate((element: Styled) => {
    const { color, fontFamily } = element.ownerDocument.defaultView.getComputedStyle(element);

    return { color, fontFamily };
  });

  return style;
}

// When a commit made on 30 November 2026 at the time, in UTC, was made, in seconds since 1970.
function on30November(hours: number, minutes: number): number {
  return Date.UTC(2026, 10, 30, hours, minutes) / 1000;
}

test("a selected commit's bar shows its whole message in the diff's monospace font, with the trailers git finds at its end dimmed", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(
    repository,
    "Change a\n\nBecause a was wrong.\n\nCo-Authored-By: Claude <noreply@anthropic.com>",
  );

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (1)", "Change a").click();

  const bar = commitBar(page, shortOf(repository));
  const message = bar.getByText("Because a was wrong.");
  const trailers = bar.getByText("Co-Authored-By: Claude <noreply@anthropic.com>", { exact: true });

  await expect(line(page, "changed a")).toBeVisible();
  await expect(message).toContainText("Change a");
  await expect(trailers).toBeVisible();

  const [messageStyle, trailersStyle, labelStyle, lineStyle] = await Promise.all([
    styleOf(message),
    styleOf(trailers),
    styleOf(fact(bar, "Author").getByText("Author", { exact: true })),
    styleOf(line(page, "changed a")),
  ]);

  expect(messageStyle.fontFamily).toBe(lineStyle.fontFamily);
  expect(trailersStyle.color).toBe(labelStyle.color);
  expect(trailersStyle.color).not.toBe(messageStyle.color);
  expect(runGit(repository, ["log", "-1", "--format=%(trailers)"])).toBe(
    "Co-Authored-By: Claude <noreply@anthropic.com>\n\n",
  );
});

test("a selected commit's bar has its subject, the paragraph its message starts with, in bold, and the rest of its message as it is", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Change a\n\nBecause a was wrong.");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (1)", "Change a").click();

  const bar = commitBar(page, shortOf(repository));
  const message = bar.getByText("Because a was wrong.");

  await expect(message).toHaveText("Change a\n\nBecause a was wrong.", { useInnerText: true });
  await expect(bar.getByText("Change a", { exact: true })).toHaveCSS("font-weight", "600");
  await expect(message).toHaveCSS("font-weight", "400");
  expect(runGit(repository, ["log", "--format=%B", "-1"])).toBe(
    "Change a\n\nBecause a was wrong.\n\n",
  );
});

test("a selected commit's bar says when it was written, by its author date, and when it was committed only where that reads differently", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  commit(repository, "Rebased", {
    authored: on30November(9, 15),
    committed: on30November(11, 40),
  });
  commit(repository, "Written", {
    authored: on30November(12, 5),
    committed: on30November(12, 5),
  });
  await page.clock.setFixedTime(on30November(14, 10) * 1000);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Rebased").click();

  const rebased = commitBar(page, shortOf(repository, "HEAD~1"));

  await expect(fact(rebased, "Authored")).toHaveText("Authored30 Nov 2026, 09:15 · 4h ago");
  await expect(fact(rebased, "Committed")).toHaveText("Committed30 Nov 2026, 11:40");

  await commitRow(page, "COMMITS (2)", "Written").click();

  const written = commitBar(page, shortOf(repository));

  await expect(fact(written, "Authored")).toHaveText("Authored30 Nov 2026, 12:05 · 2h ago");
  await expect(fact(written, "Committed")).toHaveCount(0);
  expect(runGit(repository, ["log", "-2", "--format=%at %ct"])).toBe(
    `${on30November(12, 5)} ${on30November(12, 5)}\n${on30November(9, 15)} ${on30November(11, 40)}\n`,
  );
});

test("a selected commit's bar says how many files it changes, and how many lines they add and remove, as git counts them", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  writeFile(repository, "b.txt", "b\nb\n");
  writeFile(repository, "image.bin", "\0\u0001");
  commit(repository, "Change three files");
  commit(repository, "Change nothing");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (2)", "Change three files").click();

  const changed = commitBar(page, shortOf(repository, "HEAD~1"));

  await expect(fact(changed, "Changed")).toHaveText("Changed3 files +3 −1");
  await expect(fact(changed, "Parents")).toHaveCount(0);
  expect(runGit(repository, ["diff", "--shortstat", "HEAD~2", "HEAD~1"])).toBe(
    " 3 files changed, 3 insertions(+), 1 deletion(-)\n",
  );

  await commitRow(page, "COMMITS (2)", "Change nothing").click();

  await expect(fact(commitBar(page, shortOf(repository)), "Changed")).toHaveText("ChangedNo files");
  expect(runGit(repository, ["diff", "--shortstat", "HEAD~1", "HEAD"])).toBe("");
});

test("a merge commit's bar names its parents, and the one its files show from", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  runGit(repository, ["checkout", "--quiet", "-b", "side"]);
  commitFile(repository, "side.txt", "side\n", "Add side");
  runGit(repository, ["checkout", "--quiet", "fix-login"]);
  commitFile(repository, "line.txt", "line\n", "Add line");
  runGit(repository, ["merge", "--quiet", "--no-ff", "--message", "Merge side", "side"]);

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (3)", "Merge side").click();

  const first = shortOf(repository, "HEAD^1");
  const second = shortOf(repository, "HEAD^2");

  await expect(fact(commitBar(page, shortOf(repository)), "Parents")).toHaveText(
    `Parents${first} and ${second}, diffed against ${first}`,
  );
  expect(
    runGit(repository, ["rev-list", "--parents", "-1", "HEAD"]).trim().split(" "),
  ).toHaveLength(3);
});

test("a commit without a parent's bar says it has none, as a root commit", async ({
  app,
  page,
  repository,
}) => {
  startOn(repository, "main");
  writeFile(repository, "a.txt", "a\n");
  commit(repository, "Start");
  remoteBranch(repository, "origin/main");

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "RECENT COMMITS", "Start").click();

  await expect(fact(commitBar(page, shortOf(repository)), "Parents")).toHaveText(
    "ParentsNone, a root commit",
  );
  expect(runGit(repository, ["rev-list", "--parents", "HEAD"]).trim().split(" ")).toHaveLength(1);
});

test("a selected commit's bar lists its facts one to a row, each after its label, with what they say lined up", async ({
  app,
  page,
  repository,
}) => {
  branchOff(repository);
  writeFile(repository, "a.txt", "changed a\n");
  commit(repository, "Change a", { author: "Ada Lovelace" });

  await app.openPanel();
  await showTab(page, "Commits");
  await commitRow(page, "COMMITS (1)", "Change a").click();

  const bar = commitBar(page, shortOf(repository));
  const hash = runGit(repository, ["rev-parse", "HEAD"]).trim();

  await expect(fact(bar, "Changed")).toHaveText("Changed1 file +1 −1");

  const said = await Promise.all(
    [
      fact(bar, "Author").getByText("Ada Lovelace", { exact: true }),
      fact(bar, "Authored").getByText(/ ago$/u),
      fact(bar, "Changed").getByText("1 file +1 −1", { exact: true }),
      fact(bar, "Hash").getByText(hash, { exact: true }),
    ].map(box),
  );

  expect(said.map(({ x }) => x)).toStrictEqual(said.map(() => said[0]?.x));
  expect(said.map(({ y }) => y)).toStrictEqual(said.map(({ y }) => y).toSorted((a, b) => a - b));
  expect(new Set(said.map(({ y }) => y)).size).toBe(said.length);
  expect(runGit(repository, ["log", "-1", "--format=%aN"])).toBe("Ada Lovelace\n");
});
