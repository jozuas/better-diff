import { expect, test } from "vitest";

import type { ReviewComment } from "../shared/review";
import { commit } from "../test/commits";
import { withPending } from "../test/pending-review";
import type { Pending, Reviewing } from "../test/pending-review";
import { replyOf } from "../test/replies";
import { runGit, timeout, writeFile } from "../test/repository";
import { withVariable } from "../test/variables";

const comment: ReviewComment = { path: "a.txt", side: "new", line: 5, id: 1, body: "Why?" };

const other: ReviewComment = { ...comment, id: 2, line: 6, body: "Another" };

const reply = replyOf({ thread: "PRRT_0" });

const both: Partial<Pending> = { comments: [comment], message: "Hm" };

type Answer = Awaited<ReturnType<Reviewing["postAll"]>>;

function stopped(
  why: Extract<Answer, { kind: "stopped" }>["why"],
  url: string | null = null,
): Answer {
  return { kind: "stopped", why, url };
}

interface Stopping {
  // What pends as it's asked to be posted.
  pending: Partial<Pending>;
  // What's posted, once something's happened.
  post: (reviewing: Reviewing) => Promise<Answer>;
  answer: Answer;
}

const refusedOwn =
  "Could not request changes for pull request review. Can not request changes on your own pull request";

test.each<[string, Stopping]>([
  [
    "a comment would go elsewhere than the view showed",
    {
      pending: both,
      post: async ({ input, post }) => {
        const given = await input();
        const [first] = given.comments;
        const place = { path: "a.txt", side: "RIGHT", line: 6 } as const;

        const answer = await post({ ...given, comments: [{ comment, ...first, place }] });

        return answer;
      },
      answer: stopped("changed"),
    },
  ],
  [
    "a comment can't be posted any more",
    {
      pending: { comments: [comment, other] },
      post: async ({ repository, input, post }) => {
        const given = await input();

        writeFile(repository, "a.txt", "changed\n");

        const answer = await post(given);

        return answer;
      },
      answer: stopped("changed"),
    },
  ],
  [
    "a comment's been edited since",
    {
      pending: { comments: [{ ...comment, body: "Why not?" }] },
      post: async ({ input, post }) => {
        const { comments, ...given } = await input();

        const answer = await post({
          ...given,
          comments: comments.map(({ place }) => ({ place, comment })),
        });

        return answer;
      },
      answer: stopped("edited"),
    },
  ],
  [
    "a reply's been deleted since",
    {
      pending: both,
      post: async ({ postAll }) => {
        const answer = await postAll({ replies: [reply] });

        return answer;
      },
      answer: stopped("edited"),
    },
  ],
  [
    "the message has been changed since",
    {
      pending: both,
      post: async ({ postAll }) => {
        const answer = await postAll({ message: "Hmm" });

        return answer;
      },
      answer: stopped("edited"),
    },
  ],
  [
    "it says nothing, though it isn't approving",
    {
      pending: { message: " \n" },
      post: async ({ postAll }) => {
        const answer = await postAll();

        return answer;
      },
      answer: stopped("edited"),
    },
  ],
  [
    "the pull request's commits can't be fetched",
    {
      pending: { message: "Hm" },
      post: async ({ postAll }) => {
        const answer = await postAll({ head: "1".repeat(40) });

        return answer;
      },
      answer: stopped("missing"),
    },
  ],
  [
    "GitHub refuses it, as changes requested of one's own pull request",
    {
      pending: both,
      post: async ({ postAll }) => {
        const answer = await postAll({ verdict: "REQUEST_CHANGES" });

        return answer;
      },
      answer: { kind: "refused", reason: refusedOwn },
    },
  ],
  [
    "GitHub refuses a comment, as on a commit that isn't the pull request's",
    {
      pending: both,
      post: async ({ repository, input, post }) => {
        const given = await input();

        runGit(repository, ["checkout", "--quiet", "--detach"]);
        writeFile(repository, "b.txt", "b\nb\n");

        const answer = await post({ ...given, head: commit(repository) });

        return answer;
      },
      answer: { kind: "refused", reason: "The commitOID is not part of the pull request" },
    },
  ],
  [
    "GitHub refuses a reply, as to a thread that's gone",
    {
      pending: { ...both, replies: [reply] },
      post: async ({ postAll }) => {
        const answer = await postAll();

        return answer;
      },
      answer: {
        kind: "refused",
        reason: "Could not resolve to a node with the global id of 'PRRT_0'",
      },
    },
  ],
  [
    "GitHub refuses to be posted to so fast",
    {
      pending: both,
      post: async ({ github, url, postAll }) => {
        github.change(url, { isTooSoon: true });

        const answer = await postAll();

        return answer;
      },
      answer: stopped("tooFast"),
    },
  ],
  [
    "nobody's signed in to GitHub on the host",
    {
      pending: both,
      post: async ({ input, post }) => {
        const given = await input();

        const answer = await withVariable("GH_CONFIG_DIR", "/nowhere", async () => {
          const came = await post(given);

          return came;
        });

        return answer;
      },
      answer: { kind: "signedOut" },
    },
  ],
])(
  "nothing's posted, or left on GitHub, and all of it pends on, and why is said to whoever settles it next, where %s",
  async (_, stopping) => {
    await withPending(async (reviewing) => {
      reviewing.keep(stopping.pending);

      const before = reviewing.pending();

      await expect(stopping.post(reviewing)).resolves.toStrictEqual(stopping.answer);
      expect(reviewing.posted()).toStrictEqual([]);
      expect(reviewing.pending()).toStrictEqual(before);
      await expect(reviewing.cameOf(null)).resolves.toMatchObject({
        isSettled: true,
        came: { kind: "nothing", why: stopping.answer },
        pullRequest: { repository: "ada/app", number: 1 },
      });
    }, "octocat");
  },
  timeout,
);
