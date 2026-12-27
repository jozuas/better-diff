import type { Locator, Page } from "@playwright/test";

import { threadsRead } from "../test/pull-threads";
import { writeFile } from "../test/repository";
import { commitTwice } from "./commits";
import { expect, test } from "./fixtures";
import { box, openFile } from "./panel";
import { notice, onPull, openEmptyReview } from "./posting";
import { openOverview, openPullOf, pullBar, reviewBy } from "./pull-overview";
import { changeA } from "./review";
import { answerGitHub, pullIn, showPull, threadOf } from "./threads";

// What the page has of an element that can be too narrow for its text.
interface Cut {
  scrollWidth: number;
  clientWidth: number;
}

// An element on the page, which the tests typecheck without the DOM library to describe.
interface Styled {
  ownerDocument: { defaultView: { getComputedStyle: (element: Styled) => { color: string } } };
}

// Whether some of its text is past its end.
async function isCut(text: Locator): Promise<boolean> {
  const cut = await text.evaluate(({ scrollWidth, clientWidth }: Cut) => scrollWidth > clientWidth);

  return cut;
}

// Where what's said of the commits that aren't here is, from the rest of the pull request's line, in a
// window that wide, where all but the title shows whole.
async function placeIn(page: Page, width: number): Promise<"beside" | "under"> {
  const title = pullBar(page).getByText(/^#12 Count requests/u);
  const rest = pullBar(page).getByText("\u00B7 ada \u00B7 Changes requested");
  const behind = pullBar(page).getByText("2 commits on GitHub aren't here", { exact: true });

  await page.setViewportSize({ width, height: 700 });
  await expect(rest).toBeInViewport({ ratio: 1 });
  await expect(behind).toBeInViewport({ ratio: 1 });
  expect(await Promise.all([title, rest, behind].map(isCut))).toStrictEqual([true, false, false]);

  const line = await box(rest);
  const { y } = await box(behind);

  return y >= line.y + line.height ? "under" : "beside";
}

// Has the link be in the colour of the text beside it, and underlined.
async function expectReadable(link: Locator, beside: Locator): Promise<void> {
  const color = await beside.evaluate(
    (text: Styled) => text.ownerDocument.defaultView.getComputedStyle(text).color,
  );

  await expect(link).toHaveCSS("color", color);
  await expect(link).toHaveCSS("text-decoration-line", "underline");
}

test("on a line over a file, a pull request's title is cut short, but neither whose it is, nor where it stands, nor that it has commits that aren't here, which goes under those where there's no room beside them", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, {
    title: "Count requests in a sliding window instead of a fixed one, however long it is",
  });

  await pull.review({ author: "grace", state: "CHANGES_REQUESTED", body: "No" });

  for (const content of ["c\n", "changed c\n"]) {
    pull.push((clone) => {
      writeFile(clone, "c.txt", content);
    });
  }

  await openOverview(page, app, pull);
  await openFile(page, "COMMITTED FILES (2)", "b.txt");

  expect(await placeIn(page, 1100)).toBe("beside");
  expect(await placeIn(page, 900)).toBe("under");
});

test("a word too long for a line goes on on the next, in a pull request's description, a review of it, and a thread", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const word = "RateLimiterStoreWindowCounter".repeat(12);
  const body = `${word}\n\n- \`${word}\``;
  const pull = await openPullOf(repository, pullRequest, { body });

  await pull.review({
    author: "grace",
    body,
    threads: [{ path: "a.txt", line: 1, body }],
  });
  await page.setViewportSize({ width: 1000, height: 900 });
  await openOverview(page, app, pull);

  const paragraphs = page.getByRole("paragraph").filter({ hasText: word });
  const items = page.getByRole("listitem").filter({ hasText: word });

  await expect(reviewBy(page, "grace")).toContainText(word);
  await expect(threadOf(page, "grace")).toContainText(word);
  await expect(paragraphs).toHaveCount(3);
  await expect(items).toHaveCount(3);

  const said = [...(await paragraphs.all()), ...(await items.all())];

  expect(await Promise.all(said.map(isCut))).toStrictEqual(said.map(() => false));
});

// How far in from where the paragraph starts each of those shown does, to the pixel.
async function insetsOf(shown: readonly Locator[], paragraph: Locator): Promise<number[]> {
  const start = await box(paragraph);
  const boxes = await Promise.all(shown.map(box));

  return boxes.map(({ x }) => Math.round(x - start.x));
}

test("a list with checkboxes has room for the bullets of its other items, as one without has, and its checkboxes in their place", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest, {
    body: "Before merging:\n\n- needs the flag\n- [ ] changelog\n\nIt also:\n\n- counts requests",
  });

  await openOverview(page, app, pull);

  const start = page.getByText("Before merging:", { exact: true });
  const items = page.getByRole("listitem").filter({ hasText: /^(?:needs|changelog|counts)/u });
  const check = page.getByRole("checkbox", { name: "Task: changelog", exact: true });

  await expect(items).toHaveText(["needs the flag", "changelog", "counts requests"]);
  expect(await insetsOf([...(await items.all()), check], start)).toStrictEqual([20, 20, 20, 1]);
});

test.describe("in Paseo's dark theme", () => {
  test.use({ colorScheme: "dark" });

  test("the link to where gh is got, in the Pull request tab, reads as the text around it does", async ({
    app,
    page,
    repository,
  }) => {
    changeA(repository);

    const github = await answerGitHub(page, []);

    github.failure = { kind: "missing" };
    await app.openPanel();
    await showPull(page);

    await expectReadable(
      pullIn(page).getByText("https://cli.github.com", { exact: true }),
      pullIn(page).getByText(/Install it/u),
    );
  });

  test("a link in the review reads as the text around it does", async ({
    app,
    page,
    repository,
  }) => {
    const pending = "https://github.com/octo/sample/pull/12#pullrequestreview-7";

    commitTwice(repository);
    await onPull(page, { read: threadsRead({ threads: [], pending }) });
    await app.openPanel();

    const said = notice(await openEmptyReview(page), /^You have a review pending/u);

    await expectReadable(
      said.getByText("Open on GitHub", { exact: true }),
      said.getByText(/^You have a review pending/u),
    );
  });
});
