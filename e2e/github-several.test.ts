import { runGit } from "../test/repository";
import { fact } from "./commits";
import { expect, test } from "./fixtures";
import { confirmButton, openEmptyReview, postButton, postQuestion } from "./posting";
import { openOverview, openPullOf, pullBar } from "./pull-overview";
import { listedUnder, messageBox } from "./review";
import { openedBy, standingAt } from "./threads";

test("a second pull request opened from the branch doesn't take the first one's place, nor its review, and is said to be open too", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);
  const beside = pull.url.replace(/12$/u, "13");

  await openOverview(page, app, pull);

  const opened = await openEmptyReview(page);

  await page.keyboard.type("Good to go");
  runGit(repository, ["branch", "next", "main"]);
  await pull.openBeside({ number: 13, base: "next", title: "Fix the login in the next one" });
  await pull.found();
  await page.reload();

  await expect(fact(pullBar(page), "Also")).toContainText(
    "#13, into next, is open from this branch too",
  );
  expect(
    await openedBy(
      page,
      async () => {
        await pullBar(page)
          .getByRole("link", { name: "#13, into next, is open from this branch too", exact: true })
          .click();
      },
      beside,
    ),
  ).toBe(beside);
  await expect(fact(pullBar(page), "State")).toContainText("Open into main");
  await expect(standingAt(page, "#12")).toBeVisible();

  await openEmptyReview(page);
  await expect(messageBox(opened)).toHaveValue("Good to go");
  await postButton(opened).click();
  await expect(postQuestion(opened)).toContainText(`Post the message to ${pull.repository} #12`);
  await confirmButton(opened).click();
  await expect(opened).toBeHidden();
  await expect
    .poll(async () => {
      const reviews = await pull.reviews();

      return reviews.map(({ body }) => body);
    })
    .toStrictEqual(["Good to go"]);
});

test("once a pull request's closed, another open from its branch has its place, and what was written for the first is listed as that one's, with a link to it", async ({
  app,
  page,
  pullRequest,
  repository,
}) => {
  const pull = await openPullOf(repository, pullRequest);

  await openOverview(page, app, pull);

  const opened = await openEmptyReview(page);

  await page.keyboard.type("Good to go");
  await page.keyboard.press("Escape");
  await expect(opened).toBeHidden();

  runGit(repository, ["branch", "next", "main"]);
  await pull.openBeside({ number: 13, base: "next" });
  await pull.change({ state: "CLOSED" });
  await pull.found();

  await expect(standingAt(page, "#13")).toBeVisible({ timeout: 15_000 });
  await expect(
    fact(page.getByRole("group", { name: "Overview of pull request #13", exact: true }), "State"),
  ).toContainText("Open into next");

  await openEmptyReview(page);

  const closed = listedUnder(opened, "For #12, which is closed");

  await expect(closed).toContainText("Good to go");
  expect(
    await openedBy(
      page,
      async () => {
        await closed.getByRole("link", { name: "Open #12 on GitHub", exact: true }).click();
      },
      pull.url,
    ),
  ).toBe(pull.url);
  await expect(messageBox(opened)).toHaveValue("");
});
