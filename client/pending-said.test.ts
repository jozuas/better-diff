import { expect, test } from "vitest";

import { pullThread, threadComment } from "../test/pull-threads";
import type { Reviewed } from "./marks";
import {
  commentDescribed,
  listedDescribed,
  repliesPending,
  replyDescribed,
  threadDescribed,
  fileDescribed,
} from "./pending-said";
import type { ListedThread } from "./pull-threads";
import type { ListedComment } from "./review-list";
import { goneFor } from "./review-text";

const target = { path: "README.md", side: "new", line: 14 } as const;
const comment = { ...target, id: 1, body: "Why *this*\none?" };

const reviewed: ListedComment = {
  comment,
  target,
  placed: "unread",
  text: "",
  order: 1,
  base: null,
  change: undefined,
};

const listed: ListedThread = {
  thread: pullThread({ id: "limits", comments: [threadComment({ author: "bob" })] }),
  path: "src/rate-limiter.ts",
  place: undefined,
  inCommits: undefined,
  target: { path: "src/rate-limiter.ts", side: "new", line: 41 },
  file: undefined,
};

const other = { ...listed, thread: pullThread({ id: "other" }), path: "b.ts" };

test("a comment being written is described by the line it's on, or its lines, and its file, and by whether they're removed", () => {
  expect(commentDescribed(target, { isRemoved: false })).toBe("On line 14 of README.md");
  expect(commentDescribed(target, { isRemoved: true })).toBe("On removed line 14 of README.md");
  expect(
    commentDescribed({ ...target, start: { side: "new", line: 13 } }, { isRemoved: false }),
  ).toBe("On lines 13\u201314 of README.md");
});

test("one pending is described by how it starts too, as text, and by what there is to say of where it goes", () => {
  const { body } = comment;

  expect(commentDescribed(target, { isRemoved: false, body })).toBe(
    "On line 14 of README.md: \u201CWhy this one?\u201D",
  );
  expect(
    commentDescribed(target, { isRemoved: false, body, note: "Push its line to post it" }),
  ).toBe("On line 14 of README.md: \u201CWhy this one?\u201D. Push its line to post it");
});

test("one the review lists is described by whether its line's removed, by why it can't be posted, and by whether its line's gone", () => {
  const places = new Map([[1, { kind: "not", why: "unpushed" }]] as const);
  const starts = "line 14 of README.md: \u201CWhy this one?\u201D";

  expect(listedDescribed(reviewed, undefined, false)).toBe(`On ${starts}`);
  expect(listedDescribed(reviewed, places, false)).toBe(`On ${starts}. Push its line to post it`);
  expect(listedDescribed(reviewed, places, true)).toBe(
    `On ${starts}. Goes to an agent with your review. To post it, push its line`,
  );
  expect(
    listedDescribed(
      { ...reviewed, target: { ...target, side: "old" }, placed: "gone" },
      places,
      false,
    ),
  ).toBe(`On removed ${starts}. ${goneFor}`);
});

test("a reply's described by who started the thread it's to, and where that is, by how it starts, and by whether it's to resolve it", () => {
  const threads = { listed: [other, listed] };
  const said = { body: "*Bounded*", note: "Resolves once posted" };

  expect(replyDescribed(threads, "limits")).toBe("To bob, line 41 of src/rate-limiter.ts");
  expect(replyDescribed(threads, "limits", said)).toBe(
    "To bob, line 41 of src/rate-limiter.ts: \u201CBounded\u201D. Resolves once posted",
  );
  expect(replyDescribed({ listed: [{ ...listed, target: undefined }] }, "limits")).toBe(
    "To bob, src/rate-limiter.ts",
  );
});

test("a reply's described by whether the thread it's to is changed only here too, as that's marked", () => {
  const place = { kind: "nowhere" as const, why: "file" as const, path: null };
  const threads = [{ ...place, file: "unpushed" as const }, place];

  expect(
    threads.map((each) => replyDescribed({ listed: [{ ...listed, place: each }] }, "limits")),
  ).toStrictEqual([
    "To bob, line 41 of src/rate-limiter.ts, File changed, not pushed",
    "To bob, line 41 of src/rate-limiter.ts",
  ]);
});

test("a reply to a thread that's gone, or while none are read, is described by how it starts alone", () => {
  const unread: undefined[] = [];
  const said = { body: "Bounded" };

  expect(replyDescribed({ listed: [other] }, "limits")).toBeUndefined();
  expect(replyDescribed({ listed: [other] }, "limits", said)).toBe("\u201CBounded\u201D");
  expect(replyDescribed(unread[0], "limits", said)).toBe("\u201CBounded\u201D");
});

test("a thread's row is described by how many replies are pending to it, if any", () => {
  expect([0, 1, 2].map(repliesPending)).toStrictEqual([
    undefined,
    "1 reply pending",
    "2 replies pending",
  ]);
});

test("a thread's described by how it starts, and by the replies pending to it, if any", () => {
  const thread = pullThread({ comments: [threadComment({ body: "Why **grace**?" })] });

  expect(threadDescribed(thread, 0)).toBe("\u201CWhy grace?\u201D");
  expect(threadDescribed(thread, 2)).toBe("\u201CWhy grace?\u201D. 2 replies pending");
  expect(threadDescribed(pullThread({ comments: [] }), 1)).toBe("1 reply pending");
});

test("a thread that's been answered is described by the last answer too, whose it is and how it starts", () => {
  const [first, second, last] = [
    threadComment({ body: "Why bump here?" }),
    threadComment({ author: "bob", body: "Ask ada" }),
    threadComment({ author: "ada", body: "New `Store` method, so a minor." }),
  ];

  expect(threadDescribed(pullThread({ comments: [first, second, last] }), 1)).toBe(
    "\u201CWhy bump here?\u201D. Last by ada: \u201CNew Store method, so a minor.\u201D. 1 reply pending",
  );
});

test.each<[Reviewed | undefined, number, string | undefined]>([
  ["reviewed", 0, "Reviewed"],
  ["reviewed", 2, "Reviewed, 2 pending comments"],
  ["changed", 1, "Changed since you reviewed it, 1 pending comment"],
  ["unmarked", 1, "1 pending comment"],
  ["unmarked", 0, undefined],
  [undefined, 0, undefined],
])("a file that's %s, with %i comments pending, is described as %j", (review, pending, said) => {
  expect(fileDescribed(review, pending)).toBe(said);
});
