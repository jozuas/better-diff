import type { PluginTheme } from "@getpaseo/plugin";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import type { ReactElement } from "react";
import { useContext } from "react";

import type { ReviewComment } from "./comments";
import { FontSizesContext, widthOf } from "./fonts";
import { LateList, LeftBehindList } from "./left-behind-list";
import type { ListFocus, ListPlace } from "./list-focus";
import { ReviewReplies } from "./listed-replies";
import type { PullThreads } from "./pull-context";
import type { Questions } from "./questions";
import { ReviewFiles } from "./review-files";
import type { ShownFile } from "./review-list";
import type { ReviewListing } from "./review-listing";
import type { Posting } from "./review-posting";
import { useReviewStyles } from "./review-styles";
import type { GoingOn } from "./unsaved-row";

export interface Showing {
  // Opens a comment's file's diff, and shows it there, and whether it can open it.
  onShow: (comment: ReviewComment, file: ShownFile) => void;
  canShow: (file: ShownFile) => boolean;
  // Opens a file whose diff has a thread's line, and shows a reply to it there.
  onShowThread: PullThreads["onShow"];
}

interface ReviewListsProps extends Showing, GoingOn, Pick<Posting, "places"> {
  listing: ReviewListing;
  // The places in the review after its message, in their order, and what moves focus among them.
  order: readonly ListPlace[];
  focus: ListFocus;
  questions: Questions;
  // Discards the review, once confirmed.
  onDiscard: () => void;
  // Whether where the comments go on the pull request matters less than what else there is to do with
  // them, as on the viewer's own.
  isQuiet: boolean;
  theme: PluginTheme;
}

// What the review lists, one after another, with the numbers of its lines in a column of one width.
export function ReviewLists({
  listing: { files, replies, left, numbers: labels },
  onShow,
  canShow,
  onShowThread,
  places,
  isQuiet,
  ...listed
}: ReviewListsProps): ReactElement {
  const styles = useReviewStyles(listed.theme);
  const fonts = useContext(FontSizesContext);
  const numbers = widthOf(labels, fonts.code);

  return (
    <ScrollView style={styles.list}>
      <LateList late={left.late} {...listed} />
      <ReviewFiles
        files={files}
        onShow={onShow}
        canShow={canShow}
        places={places}
        isQuiet={isQuiet}
        numbers={numbers}
        {...listed}
      />
      <ReviewReplies listed={replies} numbers={numbers} onShow={onShowThread} {...listed} />
      <LeftBehindList groups={left.groups} {...listed} />
    </ScrollView>
  );
}
