import type { Reply } from "../shared/replies";
import type { ListPlace } from "./list-focus";
import type { ListedThread } from "./pull-threads";
import { repliesInOrder, repliesListed } from "./replies-listed";
import type { RepliesListed } from "./replies-listed";
import { replyKey } from "./replying";
import { lineLabel } from "./review-list";
import type { ListedFile } from "./review-list";
import { lineSaid } from "./thread-listing";
import { unsavedFirst, unsavedId } from "./unsaved";

// What the review lists: the comments pending, by file, and then the replies pending, by their threads',
// each file's after what's being written of it, if anything is.
export interface ReviewListing {
  files: readonly ListedFile[];
  replies: RepliesListed;
  // The places keys move focus through in it, in their order.
  places: ListPlace[];
  // The numbers of the lines its comments and replies are on, as it shows them.
  numbers: string[];
}

// The place of what's listed with the ID, but as what's being written.
function placeOf(id: number, place: ListPlace): ListPlace {
  return id === unsavedId ? "draft" : place;
}

// The same, of the comments by file, and the replies pending to the threads as they're listed.
export function reviewListing(
  byFile: readonly ListedFile[],
  replies: readonly Reply[],
  threads: readonly ListedThread[],
): ReviewListing {
  const files = byFile.map((file) => ({
    ...file,
    comments: unsavedFirst(file.comments, ({ comment }) => comment.id),
  }));

  const pending = repliesListed(replies, threads);
  const comments = files.flatMap((file) => file.comments);

  return {
    files,
    replies: pending,
    places: [
      ...comments.map(({ comment: { id } }) => placeOf(id, id)),
      ...repliesInOrder(pending).map(({ id }) => placeOf(id, replyKey(id))),
    ],
    numbers: [
      ...comments.map(lineLabel),
      ...pending.files.flatMap((file) => file.replies.flatMap(({ to }) => lineSaid(to) ?? [])),
    ],
  };
}
