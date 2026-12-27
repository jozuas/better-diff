import { expect, test } from "./fixtures";
import { threads } from "./handed";
import { changeA } from "./review";
import { answerGitHub, pullTab, sectionOf, showPull, standingAt, threadBy } from "./threads";

test("on someone else's pull request, a thread whose last comment mentions the viewer waits for them, though they've never written in it, but not where that's only in code", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  github.threads = [
    threadBy("grace", { body: "@ada, is this yours?" }),
    threadBy("linus", { body: "Drop `@ada` here" }),
  ];
  await app.openPanel();
  await showPull(page);

  await expect(sectionOf(page, "WAITING FOR YOU (1)")).toContainText("@ada, is this yours?");
  await expect(sectionOf(page, "UNRESOLVED (1)")).toContainText("Drop @ada here");
  await expect(standingAt(page, "#12, 1 waiting for you, 1 other unresolved")).toBeVisible();
  await expect(pullTab(page)).toHaveAccessibleName("Pull request #12, 1 waiting for you");
});
