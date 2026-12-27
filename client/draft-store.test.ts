import { expect, test, vi } from "vitest";

import { pageStorage } from "../test/page-storage";
import { replyOf } from "../test/replies";
import { nothingWritten, writtenOf } from "./being-written";
import type { Editing } from "./comments";
import { draftStore } from "./draft-store";
import { leftDrafts } from "./left-drafts";
import type { Replying } from "./replying";

const comment: Editing = {
  target: { path: "a.txt", side: "new", line: 3 },
  id: undefined,
  where: "line",
};

const replyEdit: Replying = {
  pullRequest: "https://github.com/octo/sample/pull/12",
  thread: "t1",
  id: 1,
  said: "Done.",
  where: "line",
};

// A view's drafts, with how many times what shows them heard that they changed.
function heard(storage = pageStorage(), view = "one") {
  const store = draftStore(leftDrafts("w", view, storage));
  const listener = vi.fn<() => void>();
  const stop = store.subscribe(listener);

  return { store, stop, times: () => listener.mock.calls.length };
}

test("what shows a draft hears that it's another, or first loses words, or no longer does, or asks, and not each time more is written of it", () => {
  const { store, stop, times } = heard();

  store.put(writtenOf(comment, ""));
  expect(times()).toBe(1);

  store.onWrite("H");
  store.onWrite("Half");
  store.onWrite("Half a thought");

  expect([times(), store.written(), store.now().text]).toStrictEqual([
    2,
    "Half a thought",
    "Half a thought",
  ]);
  expect(store.shown()).toStrictEqual(writtenOf(comment, "H"));

  store.onWrite(" ");
  stop();
  store.end();

  expect([times(), store.now(), store.shown()]).toStrictEqual([3, nothingWritten, nothingWritten]);
});

test("leaving a draft that loses words asks first, which writing more takes back, and while nothing's written, nothing is", () => {
  const { store, times } = heard();

  store.onWrite("Half");
  store.onCancel();

  expect([times(), store.now(), store.written()]).toStrictEqual([0, nothingWritten, ""]);

  store.put(writtenOf(comment, "Half"));
  store.onCancel();

  expect(store.shown().losing).toBe("asked");

  store.onWrite("Half a thought");

  expect(store.shown().losing).toBe("changed");

  store.onCancel();
  store.onCancel();

  expect(store.shown()).toBe(nothingWritten);
});

test("an edit goes on as a new one once what it's of isn't pending", () => {
  const { store } = heard();
  const draft = writtenOf(replyEdit, "Half a thought");

  store.put(draft);
  store.keepTo([], [replyOf({ body: "Done." })]);

  expect(store.now()).toBe(draft);

  store.keepTo([{ path: "a.txt", side: "new", line: 3, id: 1, body: "" }], []);

  expect(store.now().writing).toStrictEqual({ ...replyEdit, id: undefined, said: "" });
});

test("a draft goes on as what's given while it's written, with what's written of it, and nothing does while nothing is", () => {
  const { store, times } = heard();
  const moved: Editing = { ...comment, target: { ...comment.target, line: 4 } };

  store.keepAs(moved);

  expect(store.now()).toBe(nothingWritten);

  store.put(writtenOf(comment, "Half a thought"));
  store.keepAs(comment);

  expect(times()).toBe(1);

  store.keepAs(moved);

  expect(store.now()).toStrictEqual(writtenOf(moved, "Half a thought"));
  expect([times(), store.shown().writing]).toStrictEqual([2, moved]);
});

test("a view goes on with what another left as it went, and else with what it has", () => {
  const storage = pageStorage();
  const { store } = heard(storage);
  const next = heard(storage, "two");
  const draft = writtenOf(comment, "Half a thought");

  store.put(draft);
  store.leave();
  next.store.resume();

  expect([next.store.now(), next.times()]).toStrictEqual([draft, 1]);

  next.store.onWrite("Half a thought more");
  next.store.resume();

  expect(next.store.written()).toBe("Half a thought more");
});

test("what another view left waits while words are being written, and is gone on with once they aren't", () => {
  const storage = pageStorage();
  const { store } = heard(storage);
  const next = heard(storage, "two");
  const left = writtenOf(comment, "Half a thought");
  const writing = writtenOf(replyEdit, "Done, but for one.");

  store.put(left);
  store.leave();
  next.store.put(writing);
  next.store.resume();

  expect(next.store.now()).toBe(writing);

  next.store.put(writtenOf(replyEdit, "Done."));
  next.store.resume();

  expect(next.store.now()).toStrictEqual(left);
});
