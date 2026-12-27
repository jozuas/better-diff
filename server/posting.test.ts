import * as fc from "fast-check";
import { expect, test } from "vitest";

import type { Verdict } from "../shared/posting";
import type { Reply } from "../shared/replies";
import type { CommentTarget } from "../shared/review";
import { commit, hashOf } from "../test/commits";
import { host } from "../test/github";
import { commentOn, newId, onBase, withPending } from "../test/pending-review";
import { replyOf } from "../test/replies";
import { inDirectory, runGit, timeout, writeFile } from "../test/repository";
import { threadsRead } from "../test/threads-read";

const path = "a.txt";

// A comment there on the pull request, which changes the fifth and the thirtieth of the file's lines,
// and where GitHub is to have it.
type Placed = (repository: string) => { on: Omit<CommentTarget, "path">; at: object };

const placings: Placed[] = [
  () => ({
    on: { side: "new", line: 5 },
    at: { side: "RIGHT", line: 5, startSide: null, startLine: null },
  }),
  () => ({
    on: { side: "new", line: 7, start: { side: "old", line: 4 } },
    at: { side: "RIGHT", line: 7, startSide: "RIGHT", startLine: 4 },
  }),
  (repository) => ({
    on: onBase(repository, 30),
    at: { side: "LEFT", line: 30, startSide: null, startLine: null },
  }),
  (repository) => ({
    on: { side: "new", line: 5, start: onBase(repository, 5) },
    at: { side: "RIGHT", line: 5, startSide: "LEFT", startLine: 5 },
  }),
];

// Whatever can be written that says something, control characters and Better Diff's own mark too.
const text = fc
  .oneof(
    fc.string({
      unit: fc.oneof(
        fc.constantFrom("\r", "\n", "\t", "\0", "\u{1B}", "\u{7F}", "\u{85}", "^", "[", " "),
        fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
      ),
    }),
    fc.constant("<!-- better-diff:1a -->"),
  )
  .map((written) => `${written}.`);

const written = fc.record({
  comments: fc.array(fc.record({ place: fc.constantFrom(...placings), body: text }), {
    maxLength: 3,
  }),
  replies: fc.array(text, { maxLength: 2 }),
  message: text,
  // What's written around the message.
  around: fc.constantFrom("", " \n"),
  verdict: fc.constantFrom<Verdict[]>("COMMENT", "APPROVE", "REQUEST_CHANGES"),
});

const states = { COMMENT: "COMMENTED", APPROVE: "APPROVED", REQUEST_CHANGES: "CHANGES_REQUESTED" };

function placedOn({ at, body }: { at: object; body: string }) {
  return { ...at, isReply: false, body };
}

const nothing = { comments: [], replies: [], message: "" };

test(
  "a review's posted as it's written, each comment on its line on GitHub, and each reply to its thread, and no longer pends, while what else the workspace keeps of it stays",
  async () => {
    await withPending(async ({ github, repository, url, keep, postAll, posted, ...reviewing }) => {
      await fc.assert(
        fc.asyncProperty(written, async ({ comments, replies, message, around, verdict }) => {
          github.clear(url);

          const { threads } = github.review(url, {
            author: "bob",
            threads: [{ path, line: 5, body: "Why?" }],
          });

          const thread = String(threads[0]);
          const each = comments.map(({ place, body }) => ({ ...place(repository), body }));

          keep({
            comments: each.map(({ on, body }) => commentOn(on, body)),
            replies: replies.map((body) => replyOf({ id: newId(), thread, body })),
            message: `${around}${message}${around}`,
          });

          const answer = await postAll({ verdict });

          expect(answer).toStrictEqual({
            kind: "posted",
            url: `${url}#pullrequestreview-${posted()[0]?.id.replace("PRR_", "")}`,
            comments: comments.length,
            replies: replies.length,
            left: [],
            resolved: 0,
            unresolved: [],
          });
          expect(posted()).toMatchObject([
            {
              state: states[verdict],
              body: message.trim(),
              commit: hashOf(repository, "HEAD"),
              comments: [
                ...replies.map((body) => ({ thread, isReply: true, body })),
                ...each.map(placedOn),
              ],
            },
          ]);
          expect(reviewing.pending()).toStrictEqual(nothing);
          expect(reviewing.keepsOthers()).toBe(true);
        }),
        { numRuns: 8 },
      );
    });
  },
  timeout,
);

test(
  "once a review's posted, the threads its replies resolve are, but for one that someone else has written in since",
  async () => {
    await withPending(async ({ github, url, keep, postAll, pending }) => {
      const on = { path, body: "Why?" };
      const { threads } = github.review(url, { author: "bob", threads: [on, on, on, on, on] });
      const [answered = "", twice = "", goneOn = "", already = "", open = ""] = threads;
      const read = await threadsRead();

      function resolves(thread: string): Reply {
        const seen = read.threads
          .filter(({ id }) => id === thread)
          .flatMap(({ comments }) => comments.map(({ id }) => id));

        return replyOf({ id: newId(), thread, resolves: seen });
      }

      keep({
        replies: [
          resolves(answered),
          // As it was before anyone had written in it, and then as it is.
          { ...resolves(twice), resolves: [] },
          resolves(twice),
          resolves(goneOn),
          resolves(already),
          replyOf({ id: newId(), thread: open }),
        ],
      });
      github.review(url, { author: "eve", replies: [{ thread: goneOn, body: "And this?" }] });
      github.change(url, { resolved: { thread: already, by: "bob" } });

      await expect(postAll()).resolves.toMatchObject({
        kind: "posted",
        replies: 6,
        resolved: 2,
        unresolved: [{ thread: goneOn, why: { kind: "written", by: "eve" } }],
      });
      expect(pending()).toStrictEqual(nothing);

      const now = await threadsRead();

      expect(now.threads.filter(({ isResolved }) => isResolved).map(({ id }) => id)).toStrictEqual([
        answered,
        twice,
        already,
      ]);
    });
  },
  timeout,
);

test(
  "a review with more comments than GitHub makes in time is posted all the same, once",
  async () => {
    await withPending(async ({ keep, postAll, posted, pending }) => {
      keep({ comments: Array.from({ length: 60 }, () => commentOn({ side: "new", line: 5 })) });

      await expect(postAll()).resolves.toMatchObject({ kind: "posted", comments: 60 });
      expect(posted()).toMatchObject([{ state: "COMMENTED" }]);
      expect(posted()[0]?.comments).toHaveLength(60);
      expect(pending()).toStrictEqual(nothing);
    });
  },
  timeout,
);

test(
  "a review asked to be posted twice at once is posted once, and settled only once it is",
  async () => {
    await withPending(async ({ keep, input, post, settle, posted, pending }) => {
      keep({ comments: [commentOn({ side: "new", line: 5 })], message: "Hm" });

      const given = await input();

      await expect(Promise.all([post(given), settle(), post(given)])).resolves.toMatchObject([
        { kind: "posted", comments: 1 },
        true,
        { kind: "stopped", why: "changed" },
      ]);
      expect(posted()).toMatchObject([{ state: "COMMENTED", body: "Hm" }]);
      expect(pending()).toStrictEqual(nothing);
    });
  },
  timeout,
);

test(
  "what's posted that pends again, as where another copy of the plugin keeps the review it had read before, isn't posted again with the rest",
  async () => {
    await withPending(async ({ github, url, keep, postAll, posted, pending }) => {
      const { threads } = github.review(url, { author: "bob", threads: [{ path, body: "Why?" }] });
      const reply = replyOf({ id: newId(), thread: String(threads[0]) });
      const comments = [commentOn({ side: "new", line: 5 }, "one")];
      const all = { comments, replies: [reply], message: "Hm" };
      const more = commentOn({ side: "new", line: 6 }, "other");
      const later = replyOf({ id: newId(), body: "Because" });

      keep(all);
      await postAll();
      keep(all);

      await expect(postAll()).resolves.toStrictEqual({
        kind: "stopped",
        why: "changed",
        url: null,
      });

      keep({ ...all, comments: [...comments, more], replies: [reply, later] });

      await expect(postAll({ replies: [reply] })).resolves.toMatchObject({
        kind: "posted",
        comments: 1,
        replies: 0,
        left: ["posted", "posted"],
      });
      expect(posted()).toMatchObject([
        { body: "Hm", comments: [{ body: "Done." }, { body: "one" }] },
        { body: "", comments: [{ body: "other" }] },
      ]);
      expect(pending()).toStrictEqual({ ...nothing, replies: [later] });
    });
  },
  timeout,
);

test(
  "a message written since is posted, though what's posted before it pends again beside it",
  async () => {
    await withPending(async ({ keep, postAll, posted, pending }) => {
      const both = { comments: [commentOn({ side: "new", line: 5 })], message: "Hm" };

      keep(both);
      await postAll();
      keep({ ...both, message: "Another" });

      await expect(postAll()).resolves.toMatchObject({ kind: "posted", comments: 0 });
      expect(posted()).toMatchObject([
        { body: "Hm", comments: [{ body: "Why?" }] },
        { body: "Another", comments: [] },
      ]);
      expect(pending()).toStrictEqual(nothing);
    });
  },
  timeout,
);

test(
  "the pull request's commits are fetched where they aren't here, to tell where its comments go",
  async () => {
    await withPending(async ({ repository, keep, input, post, posted }) => {
      await inDirectory(async (directory) => {
        const address = `file://${repository}`;

        runGit(directory, [
          "clone",
          "--quiet",
          "--single-branch",
          "--branch",
          "main",
          address,
          ".",
        ]);
        runGit(directory, ["config", `url.${address}.insteadOf`, `https://${host}/ada/app.git`]);
        keep({ comments: [commentOn({ side: "new", line: 4 })] });

        const given = await input();

        expect(hashOf(directory, "HEAD")).not.toBe(given.head);
        await expect(post({ ...given, directory })).resolves.toMatchObject({ kind: "posted" });
        expect(posted()).toMatchObject([{ commit: given.head, comments: [{ line: 4 }] }]);
      });
    });
  },
  timeout,
);

test(
  "what's written, or changed, as a review's posted pends on",
  async () => {
    await withPending(async ({ github, keep, postAll, posted, pending }) => {
      const comment = commentOn({ side: "new", line: 5 });
      const other = commentOn({ side: "new", line: 6 }, "Another");
      const later = { comments: [comment, other], message: "Changed" };

      keep({ comments: [comment], message: "Hm" });
      // As it's submitted, once everything's been read again.
      github.before(7, () => {
        keep(later);
      });

      await expect(postAll()).resolves.toMatchObject({ kind: "posted", comments: 1 });
      expect(posted()).toMatchObject([{ body: "Hm", comments: [{ body: "Why?" }] }]);
      expect(pending()).toStrictEqual({ comments: [other], replies: [], message: "Changed" });
    });
  },
  timeout,
);

test(
  "an approval that says nothing is posted once for a commit, until the viewer says otherwise",
  async () => {
    await withPending(async ({ github, repository, url, postAll, posted }) => {
      const first = await postAll({ verdict: "APPROVE" });

      expect(first).toMatchObject({ kind: "posted", comments: 0, replies: 0 });

      github.review(url, { author: "octocat", state: "COMMENTED", body: "Hm" });

      await expect(postAll({ verdict: "APPROVE" })).resolves.toStrictEqual(first);

      github.review(url, { author: "octocat", state: "CHANGES_REQUESTED", body: "No" });

      await expect(postAll({ verdict: "APPROVE" })).resolves.toMatchObject({ kind: "posted" });

      writeFile(repository, path, "pushed\n");

      const head = commit(repository);

      await expect(postAll({ head, verdict: "APPROVE" })).resolves.toMatchObject({
        kind: "posted",
      });
      expect(posted().map(({ state }) => state)).toStrictEqual([
        "APPROVED",
        "COMMENTED",
        "CHANGES_REQUESTED",
        "APPROVED",
        "APPROVED",
      ]);
    });
  },
  timeout,
);
