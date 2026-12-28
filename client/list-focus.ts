import type { CommentKey } from "./focus-into";
import type { CommandIn } from "./keymap";
import type { PullPlace } from "./thread-sections";

// What keys move focus to.
interface Focusable {
  focus: () => void;
}

// A message that isn't the review's, as the review lists it, by what it says: one for another pull request,
// by which that is, or one that came late.
export type MessageKey = `message:${number}:${string}` | `late:${string}`;

// Where focus is in a list: what the review says over its message, of whose links and buttons the last,
// its message, its verdict, a comment, reply or message it lists, the button that asks to post it, or its
// buttons, of which the last that can be pressed, or a place of the pull request's tab.
export type ListPlace =
  | "notices"
  | "message"
  | "verdict"
  | "post"
  | "footer"
  | CommentKey
  | MessageKey
  | PullPlace;

// Where keys move focus to in the review, its message and what it lists, or in the pull request's tab,
// as they're added until the functions adding them return are called.
export interface ListFocus {
  add: (place: ListPlace, item: Focusable) => () => void;
  // Moves focus to the place, if it shows.
  to: (place: ListPlace) => void;
  // Moves focus to the place once it shows again, as to a comment once an edit of it ends.
  backTo: (place: ListPlace) => void;
}

export function listFocus(): ListFocus {
  const items = new Map<ListPlace, Focusable>();
  let pending: ListPlace | undefined;

  return {
    add: (place, item) => {
      items.set(place, item);

      if (pending === place) {
        pending = undefined;
        item.focus();
      }

      return () => {
        if (items.get(place) === item) {
          items.delete(place);
        }
      };
    },
    to: (place) => {
      items.get(place)?.focus();
    },
    backTo: (place) => {
      pending = place;
    },
  };
}

// Moves focus to the button that asks to post the review, or while that can't be pressed, and takes none, to
// the message.
export function toPostButton({ to }: Pick<ListFocus, "to">): void {
  to("message");
  to("post");
}

// Where focus moves as what's at the place goes from the review, as a comment does once it's deleted,
// which has those places after its message, in their order: to the one that takes its place, or once
// it was the last, the one before it, or without any other, the message, rather than its buttons.
export function afterDeleted(order: readonly ListPlace[], place: ListPlace): ListPlace {
  const listed: ListPlace[] = order.filter((each) => each !== "footer");
  const at = listed.indexOf(place);

  return listed[at + 1] ?? listed[at - 1] ?? "message";
}

// Where the verdict, a comment or a reply is in the review, or a reply in the pull request's tab, which
// keys move focus through.
export interface ItemMoves {
  place: ListPlace;
  // The places in the review after its message, in its order.
  order: readonly ListPlace[];
  focus: Pick<ListFocus, "to">;
}

// Moves focus to the place in the review after the one given, 1, or before it, -1, of those after its
// message, in their order: from the first back to the message, and from the last nowhere.
export function moveIn({ place, order, focus }: ItemMoves, by: 1 | -1): void {
  const at = order.indexOf(place);

  focus.to(by === 1 ? (order[at + 1] ?? place) : (order[at - 1] ?? "message"));
}

// What keys do with focus on a comment the review lists, or on a reply it does.
export interface ItemKeys extends ItemMoves {
  // Shows it in its diff, where one can.
  onShow: (() => void) | undefined;
  onEdit: () => void;
  // Deletes it, once confirmed.
  onDelete: () => void;
  // Asks which agent to send it to, by itself, where the review doesn't send it.
  onSend?: (() => void) | undefined;
  // Discards the review, once confirmed, where it's listed in that.
  onDiscard: (() => void) | undefined;
}

const itemCommands: Record<CommandIn<"reviewItem">, (keys: ItemKeys) => void> = {
  down: (keys) => {
    moveIn(keys, 1);
  },
  up: (keys) => {
    moveIn(keys, -1);
  },
  show: ({ onShow }) => {
    onShow?.();
  },
  edit: ({ onEdit }) => {
    onEdit();
  },
  delete: ({ onDelete }) => {
    onDelete();
  },
  send: ({ onSend }) => {
    onSend?.();
  },
  discardReview: ({ onDiscard }) => {
    onDiscard?.();
  },
};

// Does what the command does with focus on a comment the review lists, or on one of its buttons,
// which Enter presses, and says whether it did anything: a letter that does nothing starts the message.
export function itemCommand(
  command: CommandIn<"reviewItem">,
  own: boolean,
  keys: ItemKeys,
): boolean {
  if ((command === "edit" && !own) || (command === "send" && keys.onSend === undefined)) {
    return false;
  }

  itemCommands[command](keys);

  return true;
}
