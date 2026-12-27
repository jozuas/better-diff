import { writeFile } from "../test/repository";
import { expect, test } from "./fixtures";
import { button, line, openFile } from "./panel";
import { changeA, comment, confirmDelete, openReview, pending } from "./review";
import {
  answerGitHub,
  buttonIn,
  expectDown,
  listedThread,
  onLine,
  onSide,
  pendingReply,
  pullPage,
  reply,
  replyEditor,
  showPull,
  threadBy,
  threadOf,
  unfinishedReply,
} from "./threads";
import { metadataSetter } from "./workspace-metadata";

test("a reply's written at the thread's end, shows there as pending, though it's not on GitHub yet, and is edited and deleted as a pending comment is", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "So it's heard");

  const shown = threadOf(page, "grace");
  const pendingOne = pendingReply(shown, "So it's heard");

  await expect(pendingOne).toContainText("Pending");
  await expectDown(
    shown.getByText("Why grace?", { exact: true }),
    pendingOne,
    buttonIn(shown, "Reply to thread"),
  );
  await expect(button(page, "Review (1)")).toBeVisible();

  await buttonIn(pendingOne, "Edit reply").click();
  await expect(replyEditor(page)).toHaveValue("So it's heard");
  await replyEditor(page).fill("So it's seen");
  await buttonIn(shown, "Save reply").click();

  const edited = pendingReply(shown, "So it's seen");

  await buttonIn(edited, "Delete reply").click();
  await confirmDelete(edited).click();

  await expect(pendingReply(page, "")).toHaveCount(0);
  await expect(button(page, "Review")).toBeVisible();

  await expect
    .poll(() => github.replies)
    .toMatchObject([
      { kind: "add", reply: { pullRequest: pullPage, thread: "grace", body: "So it's heard" } },
      { kind: "edit", body: "So it's seen", said: "So it's heard" },
      { kind: "delete" },
    ]);
});

test("Cancel leaves a reply being written, and one being edited as it was, once it's asked", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await reply(page, "grace", "So it's heard");

  const shown = threadOf(page, "grace");

  await buttonIn(pendingReply(shown, "So it's heard"), "Edit reply").click();
  await replyEditor(page).fill("Never mind");
  await buttonIn(shown, "Cancel reply").click();
  await buttonIn(shown, "Discard draft?").click();

  await expect(pendingReply(shown, "So it's heard")).toBeVisible();

  await buttonIn(shown, "Reply to thread").click();
  await replyEditor(page).fill("Never mind");
  await buttonIn(shown, "Cancel reply").click();
  await buttonIn(shown, "Discard draft?").click();

  await expect(replyEditor(page)).toHaveCount(0);
  await expect(button(page, "Review (1)")).toBeVisible();
});

test("a reply being written is kept while another file shows, and once its thread's line is gone from the diffs, set aside in the thread's row, unfinished", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  writeFile(repository, "b.txt", "one\n");

  const github = await answerGitHub(page, [{ thread: threadBy("grace"), place: onSide("new", 3) }]);

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await buttonIn(threadOf(page, "grace"), "Reply to thread").click();
  await replyEditor(page).fill("So it's heard");
  await openFile(page, "UNTRACKED FILES (1)", "b.txt");
  await expect(line(page, "one")).toBeVisible();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");

  await expect(replyEditor(page)).toHaveValue("So it's heard");

  github.places.set("grace", { kind: "nowhere", why: "gone", path: "a.txt" });
  writeFile(repository, "a.txt", "kept\nalpha\nBravo\ncharlie\ndelta\n");

  await expect(
    page.getByText(
      "The reply you were writing is no longer in its diffs. It's in the review, unfinished.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(button(page, "Review (1)")).toBeVisible();
  await showPull(page);
  await expect(unfinishedReply(listedThread(page, "grace"), "So it's heard")).toBeVisible();
});

test("Discard review deletes the replies pending too, and says how many as it asks for confirmation", async ({
  app,
  page,
  repository,
}) => {
  changeA(repository);
  await answerGitHub(page, [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 3) },
  ]);
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await comment(page, "delta", "Not needed");
  await reply(page, "grace", "So it's heard");
  await reply(page, "linus", "So it's seen");

  const opened = await openReview(page, 3);

  await buttonIn(opened, "Discard review").click();
  await buttonIn(opened, "Confirm: discard 1 comment and 2 replies?").click();

  await expect(button(page, "Review")).toBeVisible();
  await expect(pending(page, "Not needed")).toHaveCount(0);
  await expect(pendingReply(page, "")).toHaveCount(0);
  await expect(threadOf(page, "grace")).toBeVisible();
});

test("replies the workspace keeps show under their threads, but for those to another pull request's, and its row in the sidebar says how many it has", async ({
  app,
  page,
  repository,
  workspace,
}) => {
  changeA(repository);
  await answerGitHub(page, [{ thread: threadBy("grace"), place: onLine(2) }]);

  const setMetadata = await metadataSetter(page, workspace);
  const kept = { id: 1, pullRequest: pullPage, thread: "grace", body: "So it's heard" };
  const other = { ...kept, id: 2, pullRequest: `${pullPage}3`, body: "Not this" };

  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
  await expect(threadOf(page, "grace")).toBeVisible();
  await setMetadata({ "better-diff.replies": { replies: [kept, other], taken: [] } });

  await expect(pendingReply(threadOf(page, "grace"), "")).toHaveText(/So it's heard/u);
  await expect(button(page, "Review (1)")).toBeVisible();
  await expect(page.getByLabel("Pending review: 2 replies", { exact: true })).toBeVisible();
});
