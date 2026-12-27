import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import { commentDescribed, repliesPending, replyDescribed } from "./pending-said";
import type { ListedThread } from "./pull-threads";

const target = { path: "README.md", side: "new", line: 14 } as const;

const listed: ListedThread = {
  thread: pullThread({ id: "limits", comments: [threadComment({ author: "bob" })] }),
  path: "src/rate-limiter.ts",
  place: undefined,
  inCommits: undefined,
  target: { path: "src/rate-limiter.ts", side: "new", line: 41 },
  file: undefined,
};

const other = { ...listed, thread: pullThread({ id: "other" }), path: "b.ts" };

test("a comment's described by the line it's on, or its lines, and its file, and by what there is to say of where it goes", () => {
  expect(commentDescribed(target)).toBe("On line 14 of README.md");
  expect(commentDescribed({ ...target, start: { side: "new", line: 13 } })).toBe(
    "On lines 13\u201314 of README.md",
  );
  expect(commentDescribed(target, { said: "Push its line to post it", isWarning: false })).toBe(
    "On line 14 of README.md. Push its line to post it",
  );
});

test("a reply's described by who started the thread it's to, and where that is, and by whether it's to resolve it", () => {
  const threads = { listed: [other, listed] };
  const resolves = { said: "Resolves once posted", isWarning: false };

  expect(replyDescribed(threads, "limits")).toBe("To bob, line 41 of src/rate-limiter.ts");
  expect(replyDescribed(threads, "limits", resolves)).toBe(
    "To bob, line 41 of src/rate-limiter.ts, resolves once posted",
  );
  expect(replyDescribed({ listed: [{ ...listed, target: undefined }] }, "limits")).toBe(
    "To bob, src/rate-limiter.ts",
  );
});

test("a reply to a thread that's gone, or while none are read, isn't described", () => {
  const unread: undefined[] = [];

  expect(replyDescribed({ listed: [other] }, "limits")).toBeUndefined();
  expect(replyDescribed(unread[0], "limits")).toBeUndefined();
});

test("a thread's described by how many replies are pending to it, if any", () => {
  expect([0, 1, 2].map(repliesPending)).toStrictEqual([
    undefined,
    "1 reply pending",
    "2 replies pending",
  ]);
});
