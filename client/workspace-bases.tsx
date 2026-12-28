import { useRpc, useWorkspace } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useEffect } from "react";

import { basesIn, keepBaseRpc, sameBases } from "../shared/kept-base";
import type { Bases } from "../shared/kept-base";
import { pullRequestRpc } from "../shared/pull-request";
import type { PullRequest } from "../shared/pull-request";
import type { GivenBases, Picked } from "./comparison";
import { isTold, onceTold } from "./keeping-base";
import type { Keeping } from "./keeping-base";
import { UnaskedContext } from "./pull-context";
import {
  isPullRequestKept,
  isPullRequestKnown,
  isPullRequestOwn,
  pullRequestAsked,
  pullRequestQuery,
  pullRequestsBefore,
  readOn,
  unaskedIn,
} from "./pull-request";

// Changes what a tab picked, from what it has picked then.
type ChangePicked = (change: (picked: Picked) => Picked) => void;

// What the default base of the workspace is worked out by, and what has the workspace keep another
// base or forget one, and once the tab is told that it has, the tab pick what it does then, or says
// why it couldn't.
export interface BasesState {
  given: Omit<GivenBases, "pullAt">;
  // Whether it's known which pull request the branch has, or that it has none.
  isPullRequestKnown: boolean;
  // Whether it's the one Paseo last gave, as it can't ask for it now.
  isPullRequestKept: boolean;
  // The others that the workspace's branches have had.
  pullRequestsBefore: readonly PullRequest[];
  // Whether it's the viewer's, as it was last read of GitHub, if it has been.
  isPullRequestOwn: boolean | undefined;
  onKeep: (keeping: Keeping, onPicked: ChangePicked) => void;
}

interface WorkspaceBasesProps {
  workspace: string;
  // The worktree's.
  directory: string;
  // The branch checked out in it, by its full name, or null while none is, once that's listed.
  branch: string | null | undefined;
  // What compares with them.
  children: (bases: BasesState) => ReactNode;
}

// Before the workspace is known.
const none: Bases = {};

// The bases kept on the workspace, as the plugin's server keeps them, so that they're the bases in
// its other tabs too, and on the host's other clients, as Paseo tells each of them of the
// workspace's metadata, and the workspace's pull request, as Paseo reads it.
export function WorkspaceBases({
  workspace,
  directory,
  branch,
  children,
}: WorkspaceBasesProps): ReactNode {
  const toast = useToast();
  const keepBase = useRpc(keepBaseRpc);
  const readPullRequest = useRpc(pullRequestRpc);
  const bases = useWorkspace(workspace, (each) => basesIn(each.metadata), sameBases) ?? none;
  const branchRead = useWorkspace(workspace, (each) => each.branch) ?? null;
  const read = useQuery(pullRequestQuery(workspace, branchRead, readPullRequest));
  const pullRequest = readOn(read, branch);

  const { data, mutate, reset } = useMutation({
    mutationFn: async (asked: { keeping: Keeping; onPicked: ChangePicked }) => {
      await keepBase({ workspace, directory, ...asked.keeping.kept });

      return { ...asked, answered: Date.now() };
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  useEffect(() => {
    if (data !== undefined && isTold(data.keeping.kept, data.answered, bases, Date.now())) {
      data.onPicked((picked) => onceTold(picked, data.keeping));
      reset();
    }
  }, [data, bases, reset]);

  return (
    <UnaskedContext value={unaskedIn(pullRequest)}>
      {children({
        given: { bases, pullRequest: pullRequestAsked(pullRequest) },
        isPullRequestKnown: isPullRequestKnown(pullRequest),
        isPullRequestKept: isPullRequestKept(pullRequest),
        pullRequestsBefore: pullRequestsBefore(pullRequest),
        isPullRequestOwn: isPullRequestOwn(pullRequest),
        onKeep: (keeping, onPicked) => {
          mutate({ keeping, onPicked });
        },
      })}
    </UnaskedContext>
  );
}
