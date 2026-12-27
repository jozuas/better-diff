import type { PluginCleanup } from "@getpaseo/plugin";
import type { PluginServerContext } from "@getpaseo/plugin/server";

import { basesKept } from "./server/bases";
import { readBranch } from "./server/branch-review";
import { listChanges } from "./server/changes";
import { placeComments } from "./server/comment-places";
import { readRange } from "./server/commit-ranges";
import {
  countChanged,
  listCommits,
  readCommit,
  readDistance,
  resolveCommit,
} from "./server/commits";
import {
  countCommitted,
  listCommittedFiles,
  readCommittedDiff,
  readCommittedDiffs,
} from "./server/committed";
import { listBranches, readComparison } from "./server/comparison";
import { readContents } from "./server/contents";
import { applyFile, applyLines, applyMode, readDiff } from "./server/diff";
import { readFetched } from "./server/fetched";
import { readVersions } from "./server/file-versions";
import { applyGroup, readGroup } from "./server/groups";
import { handedKept } from "./server/handed";
import { syntaxColors } from "./server/highlight";
import { ignore, readExcludesFile, readPatterns } from "./server/ignore";
import { markFiles, readReviewed } from "./server/marks";
import { readNumbering } from "./server/numbering";
import { postings } from "./server/posting";
import { readApart } from "./server/pull-apart";
import { fetchCommits } from "./server/pull-commits";
import { pullRequestsRead } from "./server/pull-requests";
import { pullThreadsRead, readsKept } from "./server/pull-threads";
import { repliesKept } from "./server/replies";
import { reviewsKept } from "./server/reviews";
import { keepReviewed, keepWorktree } from "./server/snapshots";
import { unsubscribeAll } from "./server/subscribers";
import { placeThreads } from "./server/thread-places";
import { placeThreadsBetween } from "./server/threads-between";
import { threadsResolved } from "./server/threads-resolved";
import { turns } from "./server/turns";
import { readVersion, watchChanges } from "./server/versions";
import { inTurns } from "./server/workspace-metadata";
import { branchReviewRpc } from "./shared/branch-review";
import { changesRpc, versionRpc, watchRpc } from "./shared/changes";
import {
  branchesRpc,
  changedRpc,
  commitRpc,
  commitsRpc,
  committedCountsRpc,
  committedDiffRpc,
  committedDiffsRpc,
  committedFilesRpc,
  committedNumberingRpc,
  comparisonRpc,
  distanceRpc,
  fetchedRpc,
  rangeRpc,
  resolveRpc,
} from "./shared/comparison";
import { contentsRpc } from "./shared/contents";
import {
  applyFileRpc,
  applyGroupRpc,
  applyLinesRpc,
  applyModeRpc,
  diffRpc,
  groupRpc,
} from "./shared/diff";
import { handedChangeRpc } from "./shared/handed";
import { excludesFileRpc, ignoreRpc, patternsRpc } from "./shared/ignore";
import { keepBaseRpc } from "./shared/kept-base";
import {
  commentPlacesRpc,
  postingToldRpc,
  postReviewRpc,
  settlePostingRpc,
} from "./shared/posting";
import { pullApartRpc } from "./shared/pull-apart";
import { pullRequestRpc } from "./shared/pull-request";
import {
  lastReadRpc,
  pullThreadsRpc,
  resolvedRpc,
  resolveThreadRpc,
  threadPlacesRpc,
  threadsBetweenRpc,
} from "./shared/pull-threads";
import { replyChangeRpc } from "./shared/replies";
import { reviewChangeRpc } from "./shared/review";
import { viewSettings } from "./shared/settings";
import {
  fileVersionsRpc,
  keepReviewedRpc,
  keepWorktreeRpc,
  markRpc,
  reviewedRpc,
} from "./shared/snapshots";
import { syntaxColorsRpc } from "./shared/syntax";

export default function contribute(server: PluginServerContext): PluginCleanup {
  const inTurn = inTurns();
  const reviews = reviewsKept(inTurn);
  const replies = repliesKept(inTurn);
  const handed = handedKept(inTurn);
  const { post, settle, told } = postings(inTurn);
  const bases = basesKept();
  const { readThreads, isOwn, lastRead } = readsKept(pullThreadsRead(fetchCommits));
  const threads = threadsResolved();
  const { first, after } = turns();

  server.registerSettings(viewSettings);
  server.handle(changesRpc, listChanges);
  server.handle(watchRpc, watchChanges);
  server.handle(versionRpc, readVersion);
  server.handle(diffRpc, readDiff);
  server.handle(applyLinesRpc, after(applyLines));
  server.handle(applyFileRpc, after(applyFile));
  server.handle(applyModeRpc, after(applyMode));
  server.handle(groupRpc, readGroup);
  server.handle(applyGroupRpc, after(applyGroup));
  server.handle(contentsRpc, readContents);
  server.handle(patternsRpc, readPatterns);
  server.handle(excludesFileRpc, readExcludesFile);
  server.handle(ignoreRpc, ignore);
  server.handle(syntaxColorsRpc, syntaxColors);
  server.handle(comparisonRpc, readComparison);
  server.handle(keepBaseRpc, bases.keep);
  server.handle(pullRequestRpc, pullRequestsRead(inTurn, isOwn));
  server.handle(pullThreadsRpc, readThreads);
  server.handle(lastReadRpc, lastRead);
  server.handle(pullApartRpc, readApart);
  server.handle(resolveThreadRpc, threads.resolve);
  server.handle(resolvedRpc, threads.watch);
  server.handle(threadPlacesRpc, placeThreads);
  server.handle(threadsBetweenRpc, placeThreadsBetween);
  server.handle(commentPlacesRpc, placeComments);
  server.handle(branchesRpc, listBranches);
  server.handle(distanceRpc, readDistance);
  server.handle(fetchedRpc, readFetched);
  server.handle(resolveRpc, resolveCommit);
  server.handle(commitsRpc, listCommits);
  server.handle(changedRpc, countChanged);
  server.handle(commitRpc, readCommit);
  server.handle(rangeRpc, readRange);
  server.handle(committedFilesRpc, listCommittedFiles);
  server.handle(committedCountsRpc, countCommitted);
  server.handle(committedDiffRpc, readCommittedDiff);
  server.handle(committedDiffsRpc, readCommittedDiffs);
  server.handle(committedNumberingRpc, readNumbering);
  server.handle(branchReviewRpc, readBranch);
  server.handle(reviewChangeRpc, reviews.change);
  server.handle(replyChangeRpc, replies.change);
  server.handle(handedChangeRpc, handed.change);
  server.handle(postReviewRpc, post);
  server.handle(settlePostingRpc, settle);
  server.handle(postingToldRpc, told);
  server.handle(keepWorktreeRpc, keepWorktree);
  server.handle(fileVersionsRpc, readVersions);
  server.handle(keepReviewedRpc, keepReviewed);
  server.handle(reviewedRpc, readReviewed);
  server.handle(markRpc, first(markFiles));

  return unsubscribeAll;
}
