import { workPrompt } from "./agent/index.server";
import { startedAgentsSent } from "./agents";
import { expect, test, withoutOtherAgents } from "./fixtures";
import { box, openFile } from "./panel";
import {
  agentItem,
  agentMenu,
  changeA,
  comment,
  openReview,
  pending,
  prompt,
  sendButton,
  sendTo,
} from "./review";

// The review an agent's sent of the comment "Not needed" on a.txt.
const reviewSent = expect.objectContaining({
  type: "review",
  comments: [expect.objectContaining({ filePath: "a.txt", body: "Not needed" })],
});

test("Send to agent… asks which agent to send the review to, from a menu of the workspace's agents, those active most recently first, which Escape leaves for the review, and sends it to none but the one chosen", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const reviewer = await agents.start("Reviewer");
  const second = await agents.start("Second");
  const opened = await openReview(page, 1);

  await sendButton(opened).click();

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([
    /^Second/u,
    /^Reviewer/u,
    /^New agent/u,
  ]);
  await expect(
    agentMenu(page).getByRole("menuitem", {
      name: "New agent, better-diff-test-agent/notes",
      exact: true,
    }),
  ).toBeVisible();

  await page.keyboard.press("Escape");

  await expect(agentMenu(page)).toBeHidden();
  await expect(pending(opened, "Not needed")).toBeVisible();

  await sendTo(page, opened, "Reviewer");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect.poll(reviewer.sent).toHaveLength(1);
  expect(second.sent()).toStrictEqual([]);
});

test("in the menu of agents, the pointer moves focus to the one it moves over, as ↓ and ↑ do, and Enter sends the review to the one that has it", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const reviewer = await agents.start("Reviewer");

  await agents.start("Second");
  await sendButton(await openReview(page, 1)).click();
  await agentItem(page, "Reviewer").hover();

  await expect(agentItem(page, "Reviewer")).toBeFocused();

  await page.keyboard.press("ArrowUp");

  await expect(agentItem(page, "Second")).toBeFocused();

  await agentItem(page, "Reviewer").hover({ position: { x: 20, y: 10 } });
  await expect(agentItem(page, "Reviewer")).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByText("Feedback sent to Reviewer.", { exact: true })).toBeVisible();
  await expect.poll(reviewer.sent).toHaveLength(1);
});

test("the menu of agents lists those at work after the others, as they are when it opens, marked Working, however long their titles", async ({
  agents,
  app,
  page,
  repository,
}) => {
  const title =
    "Busy with a title too long for the menu, as an agent titled after its first prompt has, which goes on and on";

  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");
  await agents.start("Reviewer");

  const opened = await openReview(page, 1);

  await expect(sendButton(opened)).toBeEnabled();

  const busy = await agents.startWorking(title);

  await sendButton(opened).click();

  const working = agentMenu(page).getByRole("menuitem", { name: `${title}, Working`, exact: true });

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([
    /^Reviewer/u,
    /^Busy/u,
    /^New agent/u,
  ]);
  await expect(working.getByText("Working", { exact: true })).toBeVisible();

  const menu = await box(agentMenu(page));
  const shown = await box(working.getByText("Working", { exact: true }));
  const panel = await box(opened);
  const send = await box(sendButton(opened));

  expect(shown.x + shown.width).toBeLessThanOrEqual(menu.x + menu.width);
  expect(menu.width).toBeLessThanOrEqual(400);
  expect(send.x + send.width).toBeLessThanOrEqual(panel.x + panel.width);

  await working.click();

  await expect(
    page.getByText(`Feedback queued for ${title} until its turn ends.`, { exact: true }),
  ).toBeVisible();

  busy.finish();

  await expect.poll(busy.sent).toHaveLength(1);
});

test("an agent at work gets the review once the turn it's taking ends, as the message it takes its next turn on, rather than in the middle of what it's doing, and Better Diff says it's queued for the agent until then", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const busy = await agents.startWorking("Busy");
  const opened = await openReview(page, 1);

  await sendTo(page, opened, "Busy");

  await expect(
    page.getByText("Feedback queued for Busy until its turn ends.", { exact: true }),
  ).toBeVisible();
  expect(busy.sent()).toStrictEqual([]);

  busy.finish();

  await expect.poll(busy.sent).toStrictEqual([[prompt, reviewSent]]);
});

test("an agent at work whose turn is stopped gets the review with the next message it's sent instead, rather than on its own", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const busy = await agents.startWorking("Busy");
  const opened = await openReview(page, 1);

  await sendTo(page, opened, "Busy");

  await expect(
    page.getByText("Feedback queued for Busy until its turn ends.", { exact: true }),
  ).toBeVisible();

  await busy.stop();
  await busy.send("Next");

  // One message, with the review and Next both in it, in whatever form Paseo writes them.
  expect(busy.sent()).toHaveLength(1);
  expect(JSON.stringify(busy.sent())).toContain("Not needed");
  expect(JSON.stringify(busy.sent())).toContain("Next");
});

test("where an agent not at work can't be sent the review, Better Diff says why, and the comments stay pending", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const refusing = await agents.startRefusing("Refusing");
  const opened = await openReview(page, 1);

  await sendTo(page, opened, "Refusing");

  await expect(page.getByText("Couldn't send feedback: Refused.", { exact: true })).toBeVisible();
  await expect(pending(opened, "Not needed")).toBeVisible();
  expect(refusing.sent()).toStrictEqual([]);
});

test("an agent the menu lists not at work that's started a turn since the menu opened gets the review once that turn ends, as it's at work as the review's sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const reviewer = await agents.start("Reviewer");
  const opened = await openReview(page, 1);

  await sendButton(opened).click();

  await expect(agentItem(page, "Reviewer")).toHaveAccessibleName(/^Reviewer, Just now$/u);

  await reviewer.work();
  await agentItem(page, "Reviewer").click();

  await expect(
    page.getByText("Feedback queued for Reviewer until its turn ends.", { exact: true }),
  ).toBeVisible();
  expect(reviewer.sent()).toStrictEqual([[{ type: "text", text: workPrompt }]]);

  reviewer.finish();

  await expect
    .poll(reviewer.sent)
    .toStrictEqual([[{ type: "text", text: workPrompt }], [prompt, reviewSent]]);
});

test("an agent the menu lists at work whose turn has ended since the menu opened is sent the review at once, as it's not at work as the review's sent", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");

  const busy = await agents.startWorking("Busy");
  const opened = await openReview(page, 1);

  await sendButton(opened).click();

  await expect(agentItem(page, "Busy")).toHaveAccessibleName("Busy, Working");

  busy.finish();

  await expect.poll(busy.working).toBe(false);
  await agentItem(page, "Busy").click();

  await expect(page.getByText("Feedback sent to Busy.", { exact: true })).toBeVisible();
  await expect.poll(busy.sent).toStrictEqual([[prompt, reviewSent]]);
});

test("the menu of agents says how long ago each agent not at work was last active, marks one whose last turn failed Error, among them, and one waiting for permission to go on Needs permission, among those at work", async ({
  agents,
  app,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");
  await agents.start("Reviewer");
  await agents.startFailing("Failed");

  const asking = await agents.startAsking("Asking");

  await agents.startWorking("Busy");

  const opened = await openReview(page, 1);

  await sendButton(opened).click();

  await expect(agentMenu(page).getByRole("menuitem")).toHaveText([
    /^Failed/u,
    /^Reviewer/u,
    /^Busy/u,
    /^Asking/u,
    /^New agent/u,
  ]);

  await Promise.all(
    ["Failed, Error", "Reviewer, Just now", "Busy, Working", "Asking, Needs permission"].map(
      async (name) => {
        await expect(agentMenu(page).getByRole("menuitem", { name, exact: true })).toBeVisible();
      },
    ),
  );

  await agentItem(page, "Asking").click();

  await expect(
    page.getByText("Feedback queued for Asking until its turn ends.", { exact: true }),
  ).toBeVisible();
  expect(asking.sent()).toStrictEqual([]);

  await asking.allow();

  await expect.poll(asking.sent).toStrictEqual([[prompt, reviewSent]]);
});

test("without an agent in the workspace, the review is sent to a new one in it, started as the agent last active on the host was", async ({
  app,
  elsewhere,
  page,
  repository,
}) => {
  changeA(repository);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "BRAVO", "Why uppercase?");
  await elsewhere.start("Elsewhere");

  const opened = await openReview(page, 1);

  await expect(sendButton(opened)).toBeEnabled();

  await sendButton(opened).click();

  await expect(agentMenu(page).getByRole("menuitem")).toHaveCount(1);
  await expect(agentMenu(page).getByRole("menuitem")).toHaveAccessibleName(
    "New agent, better-diff-test-agent/notes",
  );

  await agentItem(page, "New agent").click();

  await expect(page.getByText("Feedback sent to a new agent.", { exact: true })).toBeVisible();
  await expect(pending(page, "Why uppercase?")).toBeHidden();
  await expect
    .poll(() => startedAgentsSent(repository))
    .toMatchObject([
      [prompt, { type: "review", comments: [{ filePath: "a.txt", body: "Why uppercase?" }] }],
    ]);
});

test.describe("on a host without agents", () => {
  withoutOtherAgents();

  test("without an agent in the workspace, nor one on the host to start a new one as, the review says to start one, and can't be sent", async ({
    app,
    page,
    repository,
  }) => {
    changeA(repository);

    await app.openPanel();
    await openFile(page, "MODIFIED FILES (1)", "a.txt");
    await comment(page, "BRAVO", "Why uppercase?");

    const opened = await openReview(page, 1);

    await expect(
      opened.getByText("Start an agent in this workspace to send it feedback.", { exact: true }),
    ).toBeVisible();
    await expect(sendButton(opened)).toBeDisabled();
  });
});
