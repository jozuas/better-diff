import * as fc from "fast-check";
import { expect, test, vi } from "vitest";

import type { AsideMessage } from "../shared/aside";
import type { PullRequest } from "../shared/pull-request";
import type { ReplyChange } from "../shared/replies";
import { changedBy, noReview } from "../shared/review";
import type { Addressee, Review, ReviewChange } from "../shared/review";
import { commentBody } from "../test/comments";
import { pullRequest } from "../test/posting";
import { threadsRead } from "../test/pull-threads";
import { replyOf } from "../test/replies";
import { leftBehind, leftPlaces, leftSaid, nothingLeft, reviewHere } from "./left-behind";
import type { LeftBehind } from "./left-behind";
import type { ReviewState } from "./workspace-review";

type Pull = Parameters<typeof reviewHere>[1];

const page = "https://github.com/octo/sample/pull/12";
const read = threadsRead({ url: page });
const twelve: Pull = { isKnown: true, pullRequest, read, before: [] };
const none: Pull = { isKnown: true, pullRequest: undefined, read: undefined, before: [] };
const unknown: Pull = { ...none, isKnown: false };

function having(number: number): Pull {
  return { ...none, pullRequest: { ...pullRequest, number } };
}

// What's known of one that the branch had, the seventh but for what's given.
function hadSeven(given: Partial<PullRequest>): Partial<Pull> {
  return { before: [{ ...pullRequest, number: 7, ...given }] };
}

// The review as a view has it, with what hears it change.
function stateOf(
  { message, messageTo, aside = [], late = [] }: Review,
  onChange: ReviewState["onChange"] = () => {},
): ReviewState {
  return {
    comments: [],
    message,
    messageTo,
    reviewed: undefined,
    marks: [],
    seen: [],
    aside,
    late,
    onChange,
  };
}

const forTwelve: Review = { ...noReview, message: "Hm", messageTo: 12 };

function headings({ groups }: LeftBehind): [string, string[]][] {
  return groups.map(({ heading, items }) => [heading, items.map(({ body }) => body)]);
}

function leftOf(state: ReviewState, pull: Pull, replies = [replyOf()]): LeftBehind {
  return leftBehind({ replies, onChange: () => {} }, { ...state, pending: [] }, pull);
}

test("the review is as it's kept while its message is for the branch's pull request, or an agent, or it isn't known which the branch has", () => {
  const state = stateOf(forTwelve);
  const agents = stateOf({ ...forTwelve, messageTo: "agent" });

  expect(reviewHere(state, twelve)).toBe(state);
  expect(reviewHere(state, unknown)).toBe(state);
  expect(reviewHere(agents, none)).toBe(agents);
});

test("a message that's being typed stays its review's though the branch comes to have another pull request, and no other does", () => {
  const state = stateOf(forTwelve);

  expect(reviewHere(state, having(13), 12)).toBe(state);
  expect(reviewHere(state, none, 12)).toBe(state);
  expect(reviewHere(state, having(13), 13).message).toBe("");
  expect(reviewHere(state, having(13), "agent").message).toBe("");
});

test("a message for a pull request the branch doesn't have is no message of its review's, and is left behind", () => {
  const aside = [{ to: 7, text: "Fix." }];
  const here = reviewHere(stateOf({ ...forTwelve, aside }), none);

  expect(here).toMatchObject({ message: "", aside: [...aside, { to: 12, text: "Hm" }] });
  expect(here.messageTo).toBeUndefined();
  expect(reviewHere(stateOf(forTwelve), having(13)).message).toBe("");
});

const setsAside: ReviewChange[] = [{ kind: "setAside", to: 12 }];
const deletesOne: ReviewChange = { kind: "delete", id: 1 };

test.each<[string, ReviewChange[], ReviewChange[]]>([
  [
    "typing another message",
    [{ kind: "message", text: "F", said: "", messageTo: "agent" }],
    setsAside,
  ],
  ["restoring a review", [{ kind: "restore", comments: [], message: "Fix." }], setsAside],
  [
    "having one that came late as the review's",
    [{ kind: "useLate", message: { text: "F" } }],
    setsAside,
  ],
  ["discarding the review", [deletesOne, { kind: "message", text: "", said: "" }], []],
  ["emptying the message a review's sent with", [{ kind: "message", text: "", said: "" }], []],
  ["deleting a comment", [deletesOne], []],
])("%s sets the message aside first only where it would take its place", (_, changes, before) => {
  const onChange = vi.fn<ReviewState["onChange"]>();

  reviewHere(stateOf(forTwelve, onChange), none).onChange(...changes);

  expect(onChange.mock.calls).toStrictEqual([[...before, ...changes]]);
});

test("whichever pull request the branch comes to have, what's typed is the review's message there, and none written for another is lost", () => {
  const branch = fc.constantFrom<{ pull: Pull; messageTo: Addressee }>(
    { pull: having(12), messageTo: 12 },
    { pull: having(13), messageTo: 13 },
    { pull: none, messageTo: "agent" },
  );

  const typed = fc.tuple(
    branch,
    commentBody.filter((text) => text.trim() !== ""),
  );

  fc.assert(
    fc.property(fc.array(typed, { maxLength: 6 }), (all) => {
      let review = noReview;

      function here(pull: Pull): ReviewState {
        return reviewHere(
          stateOf(review, (...changes) => {
            review = changedBy(review, changes);
          }),
          pull,
        );
      }

      for (const [{ pull, messageTo }, text] of all) {
        const { message: said, aside, onChange } = here(pull);

        onChange({ kind: "message", text, said, messageTo });

        expect(here(pull)).toMatchObject({ message: text, late: [] });
        expect(here(pull).aside).toStrictEqual(expect.arrayContaining<AsideMessage>([...aside]));
      }
    }),
  );
});

test("replies to another pull request's threads, and messages for it, are listed under which it is, and that the branch doesn't have it, where that's known", () => {
  const replies = [
    replyOf({ id: 1, body: "One" }),
    replyOf({ id: 2, body: "Two", pullRequest: "https://github.com/octo/sample/pull/7" }),
    replyOf({ id: 3, body: "Three" }),
  ];

  const state = stateOf({ ...noReview, aside: [{ to: 12, text: "Hm" }] });

  expect(headings(leftOf(state, none, replies))).toStrictEqual([
    ["For #12, which this branch doesn't have now", ["One", "Three", "Hm"]],
    ["For #7, which this branch doesn't have now", ["Two"]],
  ]);
  expect(headings(leftOf(state, twelve, replies))).toStrictEqual([
    ["For #7, which this branch doesn't have now", ["Two"]],
    ["For #12", ["Hm"]],
  ]);
  expect(headings(leftOf(state, having(12), replies))[0]?.[0]).toBe("For #12");
  expect(headings(leftOf(state, unknown, replies))[1]?.[0]).toBe("For #7");
});

test("what's become of a pull request that something was written for is said, so far as it's known, where the branch doesn't have it", () => {
  const url = "https://github.com/octo/sample/pull/7";
  const alsoOpen = [{ number: 7, base: "next", url }];
  const state = stateOf({ ...noReview, aside: [{ to: 7, text: "Fix." }] });

  function headingOf(given: Partial<Pull>): string | undefined {
    return leftOf(state, { ...twelve, ...given }, []).groups[0]?.heading;
  }

  expect([
    headingOf(hadSeven({ state: "merged" })),
    headingOf(hadSeven({ state: "closed" })),
    headingOf({ ...hadSeven({ state: "closed" }), read: { ...read, alsoOpen } }),
    headingOf(hadSeven({})),
    headingOf(hadSeven({ number: 8, state: "closed" })),
  ]).toStrictEqual([
    "For #7, which is merged",
    "For #7, which is closed",
    "For #7, which is open from this branch too",
    "For #7, which this branch doesn't have now",
    "For #7, which this branch doesn't have now",
  ]);
  expect(headingOf({ ...hadSeven({ state: "closed" }), isKnown: false })).toBe("For #7");
  expect(headingOf({ ...having(7), ...hadSeven({ state: "closed" }) })).toBe("For #7");
});

test("the page of the pull request that something was written for is known by a reply to it, or by those the branches have or had", () => {
  const messages = stateOf({ ...noReview, aside: [{ to: 7, text: "Fix." }] });
  const seven = { ...pullRequest, number: 7 };
  const reply = replyOf({ pullRequest: "https://github.example.com/octo/sample/pull/7" });

  function pageOf(pull: Pull, replies = [reply]): string | undefined {
    return leftOf(messages, pull, replies).groups[0]?.page;
  }

  expect(pageOf({ ...none, before: [seven] })).toBe(reply.pullRequest);
  expect(
    [{ ...none, before: [{ ...seven, number: 8 }, seven] }, having(7), twelve].map((pull) =>
      pageOf(pull, []),
    ),
  ).toStrictEqual([
    "https://github.com/octo/sample/pull/7",
    "https://github.com/octo/sample/pull/7",
    undefined,
  ]);
});

test("a message set aside for the pull request the branch has is to be its review's again, while that has none", () => {
  const aside = [
    { to: 7, text: "Fix." },
    { to: 12, text: "Hm" },
  ];

  const state = stateOf({ ...noReview, aside });

  expect(leftOf(state, twelve).takesBack).toStrictEqual({ kind: "takeBack", to: 12 });
  expect(leftOf({ ...state, message: " " }, having(7)).takesBack).toStrictEqual({
    kind: "takeBack",
    to: 7,
  });

  const others = [
    leftOf({ ...state, message: "Fix." }, twelve),
    leftOf(state, having(13)),
    leftOf(state, none),
    leftOf(state, { ...twelve, isKnown: false }),
  ];

  expect(others.filter(({ takesBack }) => takesBack !== undefined)).toStrictEqual([]);
});

test("only the replies are counted, as Paseo's sidebar counts them, and each has a place, in the order listed", () => {
  const state = stateOf({ ...noReview, aside: [{ to: 12, text: "Hm" }] });
  const left = leftOf(state, none, [replyOf({ id: 4 }), replyOf({ id: 9 })]);

  expect(left.pending).toBe(2);
  expect(leftPlaces(left.groups.map(({ items }) => items))).toStrictEqual([
    "reply:4",
    "reply:9",
    "message:12:Hm",
  ]);
  expect(leftOf(stateOf(noReview), twelve)).toStrictEqual(nothingLeft);
});

test("each deletes itself alone", () => {
  const onReplies = vi.fn<(...changes: ReplyChange[]) => void>();
  const onChange = vi.fn<ReviewState["onChange"]>();
  const state = stateOf({ ...noReview, aside: [{ to: 12, text: "Hm" }] }, onChange);

  const { groups } = leftBehind(
    { replies: [replyOf({ id: 4 })], onChange: onReplies },
    { ...state, pending: [] },
    none,
  );

  for (const { onDelete } of groups.flatMap(({ items }) => items)) {
    onDelete();
  }

  expect(onReplies.mock.calls).toStrictEqual([[{ kind: "delete", id: 4, said: "Done." }]]);
  expect(onChange.mock.calls).toStrictEqual([
    [{ kind: "forget", message: { to: 12, text: "Hm" } }],
  ]);
});

const ofTwelve = { text: "Late", to: 12 };
const ofAgent = { text: "Hm" };

test("the messages that came late are listed apart, but for those for a pull request the branch doesn't have, which are among those for it", () => {
  const state = stateOf({
    ...noReview,
    aside: [{ to: 12, text: "Hm" }],
    late: [ofTwelve, ofAgent],
  });

  function listed(pull: Pull) {
    const left = leftOf(state, pull, []);

    return { groups: headings(left), late: left.late.map(({ body }) => body) };
  }

  expect(listed(none)).toStrictEqual({
    groups: [["For #12, which this branch doesn't have now", ["Hm", "Late"]]],
    late: ["Hm"],
  });
  expect(listed(twelve)).toStrictEqual({ groups: [["For #12", ["Hm"]]], late: ["Late", "Hm"] });
  expect(listed(unknown)).toStrictEqual({ groups: [["For #12", ["Hm"]]], late: ["Late", "Hm"] });
});

test("one that came late becomes the review's, or is deleted, wherever it's listed, and has a place of its own", () => {
  const onChange = vi.fn<ReviewState["onChange"]>();
  const state = stateOf({ ...noReview, late: [ofTwelve, ofAgent] }, onChange);
  const { groups, late } = leftOf(state, none, []);

  late[0]?.onUse();
  late[0]?.onDelete();
  groups[0]?.items[0]?.onDelete();

  expect(onChange.mock.calls).toStrictEqual([
    [{ kind: "useLate", message: ofAgent }],
    [{ kind: "deleteLate", message: ofAgent }],
    [{ kind: "forget", message: ofTwelve }],
  ]);
  expect(leftPlaces([late, ...groups.map(({ items }) => items)])).toStrictEqual([
    "late::Hm",
    "message:12:Late",
  ]);
});

test("a screen reader says what each is, and which pull request it's for", () => {
  expect(
    (["comment", "reply", "message"] as const).map((kind) => leftSaid({ kind }, "12")),
  ).toStrictEqual(["Comment for #12", "Reply for #12", "Message for #12"]);
});
