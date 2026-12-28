import * as fc from "fast-check";
import { expect, test } from "vitest";

import { afterDeleted, itemCommand, listFocus, toPostButton } from "./list-focus";
import type { ItemKeys, ListPlace } from "./list-focus";

// What moves focus in a review, with what it moves it to recorded by name.
function reviewing() {
  const done: string[] = [];

  return {
    done,
    focus: listFocus(),
    named: (name: string) => ({
      focus: () => {
        done.push(name);
      },
    }),
  };
}

test("focus moves in the review to its message, or a comment it lists, while each shows", () => {
  const { done, focus, named } = reviewing();

  focus.add("message", named("message"));

  const remove = focus.add(1, named("one"));

  focus.add(2, named("two"));
  focus.to(2);
  focus.to("message");
  focus.to(1);
  remove();
  focus.to(1);

  expect(done).toStrictEqual(["two", "message", "one"]);
});

test("focus that goes from what's asked before posting ends on the button that asks it, or in the message, where that takes none", () => {
  const { done, focus, named } = reviewing();

  focus.add("message", named("message"));
  toPostButton(focus);

  expect(done.at(-1)).toBe("message");

  focus.add("post", named("post"));
  toPostButton(focus);

  expect(done.at(-1)).toBe("post");
});

test("once an edit of a comment in the review ends, focus moves back to the comment, in place of where it's edited, once it shows again", () => {
  const { done, focus, named } = reviewing();
  const removeEditor = focus.add(1, named("editor"));

  focus.backTo(1);
  focus.add(2, named("two"));

  expect(done).toStrictEqual([]);

  focus.add(1, named("one"));
  removeEditor();
  focus.to(1);
  focus.add(1, named("again"));

  expect(done).toStrictEqual(["one", "one"]);
});

// The places of what's listed, in its order: comments and replies by their IDs, in no order of theirs,
// threads, and a section's heading.
const listed = fc.uniqueArray(
  fc.oneof(
    fc.integer({ min: 1, max: 50 }),
    fc.constantFrom<ListPlace>("verdict", "thread:1", "thread:2", "reply:1", "heading:resolved"),
  ),
  { minLength: 1, maxLength: 6 },
);

// The keys of a comment, with what they do recorded: which place focus moves to, and by name, what
// else each does.
function keysOf(comment: ListPlace, order: readonly ListPlace[], shows = true) {
  const done: (string | number)[] = [];

  const keys: ItemKeys = {
    place: comment,
    order,
    focus: {
      to: (place) => {
        done.push(place);
      },
    },
    onShow: shows
      ? () => {
          done.push("show");
        }
      : undefined,
    onEdit: () => {
      done.push("edit");
    },
    onDelete: () => {
      done.push("delete");
    },
    onSend: () => {
      done.push("send");
    },
    onDiscard: () => {
      done.push("discard");
    },
  };

  return { done, keys };
}

// Each place focus moves to from the comment as the key's pressed as many times as the review has
// comments, or until it's in the message.
function walked(
  order: readonly ListPlace[],
  from: ListPlace | undefined,
  command: "down" | "up",
  times = order.length,
): ListPlace[] {
  if (from === undefined || from === "message" || times === 0) {
    return [];
  }

  const reached: ListPlace[] = [];

  itemCommand(command, true, {
    ...keysOf(from, order).keys,
    focus: {
      to: (place) => {
        reached.push(place);
      },
    },
  });

  return [...reached, ...walked(order, reached[0], command, times - 1)];
}

test("in the review's list, the arrow down moves focus to each comment in turn, staying in the last, and the arrow up back to the first, and on to the message", () => {
  fc.assert(
    fc.property(listed, (order) => {
      expect(walked(order, order[0], "down")).toStrictEqual([
        ...order.slice(1),
        ...order.slice(-1),
      ]);
      expect(walked(order, order.at(-1), "up")).toStrictEqual([
        ...order.toReversed().slice(1),
        "message",
      ]);
    }),
  );
});

test.each([
  ["show", "show"],
  ["edit", "edit"],
  ["delete", "delete"],
  ["send", "send"],
  ["discardReview", "discard"],
] as const)(
  "with focus on a comment the review lists, its key for %s does that: %s",
  (command, does) => {
    const { done, keys } = keysOf(1, [1, 2]);

    expect([itemCommand(command, true, keys), done]).toStrictEqual([true, [does]]);
  },
);

test("pressing Enter on one of a listed comment's buttons presses the button, rather than edit the comment, and its other keys do as they do on the comment", () => {
  const { done, keys } = keysOf(1, [1, 2]);

  expect(itemCommand("edit", false, keys)).toBe(false);
  expect(done).toStrictEqual([]);
  expect(itemCommand("down", false, keys)).toBe(true);
  expect(done).toStrictEqual([2]);
});

test("the letter that sends a listed comment to an agent is typed, as any other is, where the review sends it", () => {
  const { done, keys } = keysOf(1, [1, 2]);

  expect(itemCommand("send", true, { ...keys, onSend: undefined })).toBe(false);
  expect(done).toStrictEqual([]);
  expect(itemCommand("send", false, keys)).toBe(true);
  expect(done).toStrictEqual(["send"]);
});

test("the key that discards the review does nothing with focus on a reply the sidebar lists, which has no review to discard", () => {
  const { done, keys } = keysOf("reply:1", ["reply:1"]);

  expect(itemCommand("discardReview", true, { ...keys, onDiscard: undefined })).toBe(true);
  expect(done).toStrictEqual([]);
});

test("the key that shows a listed comment in its diff does nothing where none can show it", () => {
  const { done, keys } = keysOf(1, [1], false);

  itemCommand("show", true, keys);

  expect(done).toStrictEqual([]);
});

// The comment that has the place of the one deleted once it's gone, or once it was the last, the one
// that's then last, or without any, the message, as a simpler model has it.
function placeTaken(order: readonly ListPlace[], deleted: ListPlace): ListPlace {
  const left = order.filter((comment) => comment !== deleted);
  const place = Math.min(order.indexOf(deleted), left.length - 1);

  return left.at(Math.max(place, 0)) ?? "message";
}

test("as a comment is deleted from the review, focus moves to the one that takes its place, or once the last is, to the one that's then last, or with none left, to the message, and never to the review's buttons", () => {
  const listedWithOne = listed.chain((order) =>
    fc.record({ order: fc.constant(order), deleted: fc.constantFrom(...order) }),
  );

  fc.assert(
    fc.property(listedWithOne, ({ order, deleted }) => {
      const taken = placeTaken(order, deleted);

      expect([
        afterDeleted(order, deleted),
        afterDeleted([...order, "footer"], deleted),
      ]).toStrictEqual([taken, taken]);
    }),
  );
});
