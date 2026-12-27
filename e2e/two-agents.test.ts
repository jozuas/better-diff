import { expect, test } from "./fixtures";
import { openA, send, threads } from "./handed";
import { agentItem, changeA } from "./review";
import {
  answerGitHub,
  leaveList,
  listUnder,
  pressOnRow,
  pullIn,
  sectionOf,
  showPull,
  standingAt,
  threadOf,
  threadRow,
} from "./threads";

test("a thread sent to another agent while one has it says so before it's sent, and then of both, and is with agents until neither has it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, threads());

  const menu = page.getByRole("dialog", { name: /^Send .+ to an agent$/u });

  github.read = { isOwn: true };
  await openA(page, app);

  const first = await agents.start("Auth fixes");

  await agents.start("Sliding window");
  await send(page, "grace", "Auth fixes", "Work");
  await expect(threadOf(page, "grace")).toContainText("With Auth fixes");
  await showPull(page);
  await pressOnRow(page, "linus", "Send to agent");
  await expect(agentItem(page, "Sliding window")).toBeVisible();
  await expect(menu).not.toContainText("goes on with");
  await page.keyboard.press("Escape");

  await pressOnRow(page, "grace", "Send to agent");
  await expect(menu).toContainText("With Auth fixes, which goes on with it");
  await agentItem(page, "Sliding window").click();

  await expect(threadRow(page, "grace")).toContainText(
    /Sliding window finished·Just now·Auth fixes still has it/u,
    { timeout: 15_000 },
  );
  await expect(threadOf(page, "grace")).toContainText("Auth fixes still has it");

  await leaveList(page);
  await page.keyboard.press("Alt+ArrowUp");

  await expect(listUnder(page, "WITH AGENTS (1)")).toContainText("Why grace?");
  await expect(standingAt(page, "#12, 1 waiting for you, 1 with an agent")).toBeVisible();

  first.finish();

  await expect(threadRow(page, "grace")).not.toContainText("Auth fixes", { timeout: 15_000 });
  await expect(threadRow(page, "grace")).toContainText("Sliding window finished");
  await expect(sectionOf(page, "WAITING FOR YOU (2)")).toBeVisible();
  await expect(pullIn(page)).not.toContainText("WITH AGENTS");
});
