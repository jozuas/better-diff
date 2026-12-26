import type { CommentKey } from "./focus-into";
import type { CommandIn } from "./keymap";

// What keys move focus to.
interface Focusable {
  focus: () => void;
}

// Where focus is in the review: its message, a comment, thread or reply it lists, or what shows the
// threads that are resolved.
export type ListPlace = "message" | "resolved" | CommentKey;

// Where keys move focus to in the review: its message, and what it lists, as they're added until the
// functions adding them return are called.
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

// Where focus moves as the comment is deleted from the review, which has those places after its
// message, in their order: to the one that takes its place, or once it was the last, the one before
// it, or without any other, the message.
export function afterDeleted(order: readonly ListPlace[], comment: ListPlace): ListPlace {
  const at = order.indexOf(comment);

  return order[at + 1] ?? order[at - 1] ?? "message";
}

// What keys do with focus on a comment the review lists.
export interface ItemKeys {
  comment: ListPlace;
  // The places in the review after its message, in its order.
  order: readonly ListPlace[];
  focus: Pick<ListFocus, "to">;
  // Shows it in its diff, where one can.
  onShow: (() => void) | undefined;
  onEdit: () => void;
  // Deletes it, once confirmed.
  onDelete: () => void;
  // Discards the review, once confirmed.
  onDiscard: () => void;
}

const itemCommands: Record<CommandIn<"reviewItem">, (keys: ItemKeys) => void> = {
  down: ({ comment, order, focus }) => {
    focus.to(order[order.indexOf(comment) + 1] ?? comment);
  },
  up: ({ comment, order, focus }) => {
    focus.to(order[order.indexOf(comment) - 1] ?? "message");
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
  discardReview: ({ onDiscard }) => {
    onDiscard();
  },
};

// Does what the command does with focus on a comment the review lists, or on one of its buttons,
// which Enter presses, and says whether it did anything.
export function itemCommand(
  command: CommandIn<"reviewItem">,
  own: boolean,
  keys: ItemKeys,
): boolean {
  if (command === "edit" && !own) {
    return false;
  }

  itemCommands[command](keys);

  return true;
}
