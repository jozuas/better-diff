import { expect, test } from "vitest";

import type { Reply } from "../shared/replies";
import { newId, withPending } from "../test/pending-review";
import { replyOf } from "../test/replies";
import { timeout } from "../test/repository";
import { threadsRead } from "../test/threads-read";

test(
  "once a review's posted, the threads its replies resolve are, but for one that someone else has written in since, and the workspace keeps how each was as that was asked",
  async () => {
    await withPending(async ({ github, url, keep, postAll, pending, seen }) => {
      const on = { path: "a.txt", body: "Why?" };
      const { threads } = github.review(url, { author: "bob", threads: [on, on, on, on, on, on] });

      const [answered = "", twice = "", goneOn = "", already = "", open = "", unread = ""] =
        threads;

      github.review(url, { author: "bob", replies: [{ thread: answered, body: "Well?" }] });

      const read = await threadsRead();

      function commentsOf(thread: string): string[] {
        return read.threads
          .filter(({ id }) => id === thread)
          .flatMap(({ comments }) => comments.map(({ id }) => id));
      }

      function resolves(thread: string): Reply {
        return replyOf({ id: newId(), thread, resolves: commentsOf(thread) });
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
          { ...resolves(unread), resolves: [] },
        ],
      });
      github.review(url, { author: "eve", replies: [{ thread: goneOn, body: "And this?" }] });
      github.change(url, { resolved: { thread: already, by: "bob" } });

      await expect(postAll()).resolves.toMatchObject({
        kind: "posted",
        replies: 7,
        resolved: 2,
        unresolved: [
          { thread: goneOn, why: { kind: "written", by: "eve" } },
          { thread: unread, why: { kind: "written", by: "bob" } },
        ],
      });
      expect(pending()).toStrictEqual({ comments: [], replies: [], message: "" });
      expect(seen()).toStrictEqual(
        [answered, twice, goneOn, already].map((thread) => ({
          thread,
          last: commentsOf(thread).at(-1),
        })),
      );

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
