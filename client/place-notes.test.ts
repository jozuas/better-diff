import { expect, test } from "vitest";

import type { CommentPlace, Unpostable } from "../shared/posting";
import { pullPage } from "../shared/pull-request";
import { commentOn, place, pullRequest } from "../test/posting";
import type { Editing } from "./comments";
import { isAsked, lastStarted, placeNotes, startedOf } from "./place-notes";
import type { PlaceNotes } from "./place-notes";

const { nothing } = { nothing: undefined };

const postable: CommentPlace = { kind: "postable", place, isWhole: true };

function not(why: Unpostable): CommentPlace {
  return { kind: "not", why };
}

const unpushed = { said: "Push its line to post it", isWarning: false };

const outside = {
  said: "Can't be posted: GitHub takes comments only within three lines of a change. Put it in your message, or on a nearer line",
  isWarning: false,
};

const { id: _, body: __, ...target } = commentOn({ line: 5 });

const started: Editing = { target, id: undefined, where: "line" };

// Comments on the first four lines, with those IDs.
const comments = [1, 2, 3, 4].map((id) => commentOn({ id, line: id }));

// What's said of those, and the one being written, but for what's given.
function notesOf(given: Partial<Parameters<typeof placeNotes>[0]>): PlaceNotes {
  return placeNotes({
    page: pullPage(pullRequest),
    isOwn: false,
    comments,
    places: nothing,
    last: nothing,
    started: nothing,
    writing: nothing,
    ...given,
  });
}

test("a comment that can't be posted says why with it, as the review does, and one that can says nothing", () => {
  const { pending } = notesOf({
    places: [
      [1, postable],
      [2, not("unpushed")],
      [3, { kind: "postable", place, isWhole: false }],
      [4, not("gone")],
    ],
  });

  expect([...pending]).toStrictEqual([
    [2, unpushed],
    [3, { said: "Goes on the last of its lines alone", isWarning: false }],
  ]);
});

test("the comment being written says where it goes, as the one started does, or as the one edited does, and what isn't a comment says nothing", () => {
  function writtenAs(writing: Pick<Editing, "id"> | undefined): PlaceNotes["written"] {
    return notesOf({
      places: [
        [1, postable],
        [2, not("unpushed")],
      ],
      last: started,
      started: [[1, not("outside")]],
      writing,
    }).written;
  }

  expect(writtenAs(started)).toStrictEqual(outside);
  expect(writtenAs({ id: 2 })).toStrictEqual(unpushed);
  expect(writtenAs({ id: 1 })).toBeUndefined();
  expect(writtenAs(nothing)).toBeUndefined();
});

test("one whose line is gone says so as it's written, new or an edit, though not with it once it's saved, as the review says so where its line would be", () => {
  const gone = { said: "No longer in its diffs", isWarning: false, isAll: true };
  const given = { places: [[1, not("gone")]], last: started } as const;
  const edited = notesOf({ ...given, writing: { id: 1 } });

  expect(edited.written).toStrictEqual(gone);
  expect([...edited.pending]).toStrictEqual([]);
  expect(
    notesOf({ ...given, started: [[1, not("gone")]], writing: started }).written,
  ).toStrictEqual(gone);
});

test("a comment just written says at once what it said as it was, until it's known where it goes, and no other does", () => {
  const written = commentOn({ id: 5, line: 5 });
  const saved = [...comments, written, commentOn({ id: 6, line: 5, path: "b.txt" })];
  const given = { comments: saved, last: started, started: [[1, not("outside")]] as const };

  expect([...notesOf({ ...given, places: [[1, postable]] }).pending]).toStrictEqual([[5, outside]]);
  expect([...notesOf({ ...given, places: [[5, not("unpushed")]] }).pending]).toStrictEqual([
    [5, unpushed],
  ]);
  expect([...notesOf({ ...given, places: [[5, postable]] }).pending]).toStrictEqual([]);
});

const forTwelve = { said: "For #12", isWarning: false, isAll: true };

test("a comment for another pull request than the branch has says which, as it's pending and as it's edited or written, whatever's known of where it goes, and nothing on a branch with none", () => {
  const its = pullPage(pullRequest);
  const page = pullPage({ ...pullRequest, number: 22 });
  const [first, ...others] = comments;
  const given = { page, comments: [{ ...commentOn(first), pullRequest: its }, ...others] };

  const places = [
    [1, not("unpushed")],
    [2, not("unpushed")],
  ] as const;

  for (const isOwn of [nothing, false, true]) {
    expect(notesOf({ ...given, isOwn, writing: { id: 1 } })).toStrictEqual({
      pending: new Map([[1, forTwelve]]),
      written: forTwelve,
    });
  }

  expect([...notesOf({ ...given, places }).pending]).toStrictEqual([
    [1, forTwelve],
    [2, unpushed],
  ]);
  expect(
    notesOf({
      ...given,
      last: started,
      started: [[1, not("outside")]],
      writing: { ...started, pullRequest: its },
    }).written,
  ).toStrictEqual(forTwelve);
  expect(notesOf({ ...given, places, writing: { id: 2 } }).written).toStrictEqual(unpushed);
  expect(notesOf({ ...given, page: nothing, writing: { id: 1 } })).toStrictEqual({
    pending: new Map(),
    written: nothing,
  });
});

test("nothing's said of where any goes until it's known, nor while the pull request's commits aren't here", () => {
  const none: PlaceNotes = { pending: new Map(), written: nothing };

  expect(notesOf({ last: started, writing: started })).toStrictEqual(none);
  expect(notesOf({ places: null, last: started, started: null, writing: started })).toStrictEqual(
    none,
  );
});

test("nothing's said of where any goes until it's known whose the pull request is", () => {
  const said = notesOf({
    isOwn: nothing,
    places: [[1, not("unpushed")]],
    last: started,
    started: [[1, not("outside")]],
    writing: started,
  });

  expect(said).toStrictEqual({ pending: new Map(), written: nothing });
});

test("the comment started last stays that as it's saved, as another's edited, and as a reply's written, until another's started", () => {
  const other: Editing = { ...started, target: commentOn({ line: 6 }) };

  expect(lastStarted(nothing, started)).toBe(started);
  expect(lastStarted(started, nothing)).toBe(started);
  expect(lastStarted(started, { target: commentOn(), id: 1, where: "line" })).toBe(started);
  expect(lastStarted(started, other)).toBe(other);
});

test("where the comment started goes is asked while it's written, once what tells its line's place is known, and not once it's saved, nor of an edit", () => {
  const anchor = { text: "a", before: [], after: [] };
  const read = { ...anchor, nearby: { before: "", after: "" } };
  const told: Editing = { ...started, target: { ...target, anchor: read } };

  expect(isAsked(told, told)).toBe(true);
  expect(isAsked({ ...started, target: { ...target, anchor } }, told)).toBe(false);
  expect(isAsked(told, nothing)).toBe(false);
  expect(isAsked(nothing, nothing)).toBe(false);

  const untold: Editing = { ...started, target: { ...target, anchor } };

  expect([untold, started].map((each) => isAsked(each, each))).toStrictEqual([false, false]);
});

test("a comment started is asked about as one pending on its lines, and none is until one's started", () => {
  expect(startedOf(started)).toStrictEqual([{ ...target, id: 1, body: "" }]);
  expect(startedOf(nothing)).toStrictEqual([]);
});

test("on the viewer's own pull request, a comment says that it goes to an agent, before what posting it takes, if anything, as it's written and once it's saved", () => {
  const said = notesOf({
    isOwn: true,
    places: [
      [1, postable],
      [2, not("unpushed")],
    ],
    last: started,
    started: [[1, not("uncommitted")]],
    writing: started,
  });

  expect([...said.pending]).toStrictEqual([
    [1, { said: "Goes to an agent with your review", isWarning: false }],
    [
      2,
      {
        said: "Goes to an agent with your review. To post it, push its line",
        isWarning: false,
      },
    ],
  ]);
  expect(said.written).toStrictEqual({
    said: "Goes to an agent with your review. To post it, commit and push its line",
    isWarning: false,
  });
});
