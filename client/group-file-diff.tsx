import type { RpcOutput } from "@getpaseo/plugin";
import type { UseQueryOptions, UseQueryResult } from "@tanstack/react-query";
import { memo, useCallback, useMemo } from "react";
import type { ReactElement } from "react";

import type { diffRpc, groupRpc } from "../shared/diff";
import { DiffBody } from "./diff-body";
import type { DiffBodyProps } from "./diff-body";
import type { GroupName, OpenFile } from "./groups";
import { Failed, Queried } from "./queried";

type Diff = RpcOutput<typeof diffRpc>;

type GroupRead = RpcOutput<typeof groupRpc>;

type DiffQuery = UseQueryOptions<Diff, Error, Diff, (string | boolean)[]>;

type ShownDiffProps = Omit<DiffBodyProps, "diff" | "scrolls">;

interface ExpandedDiffProps extends ShownDiffProps {
  diff: UseQueryResult<Diff>;
}

function ExpandedDiff({ diff, theme, ...shown }: ExpandedDiffProps): ReactElement {
  return (
    <Queried query={diff} theme={theme}>
      {(data) => <DiffBody diff={data} scrolls={false} theme={theme} {...shown} />}
    </Queried>
  );
}

interface GroupFileDiffProps extends Omit<ShownDiffProps, "file" | "onExpand" | "entireQuery"> {
  group: GroupName;
  // The query of a file's diff with its lines, and with every line of the file where `entire` says.
  query: (file: OpenFile, entire: boolean) => DiffQuery;
  // The file as the group's read has it.
  read: GroupRead["files"][number];
  // Its diff read again with its lines, once they're asked for.
  expanded: UseQueryResult<Diff> | undefined;
  // Asks for the lines of the collapsed diff of the file at the path.
  onExpand: (path: string) => void;
}

// The file's diff as the group's read has it, or why it couldn't be read, or as read again with its
// lines once they're asked for.
function FileOfGroup({
  group,
  query,
  read,
  expanded,
  onExpand,
  theme,
  ...shown
}: GroupFileDiffProps): ReactElement {
  const file = useMemo(() => ({ group, path: read.path }), [group, read.path]);

  const expand = useCallback(() => {
    onExpand(read.path);
  }, [onExpand, read.path]);

  const entireQuery = query(file, true);

  if (expanded !== undefined) {
    return (
      <ExpandedDiff
        diff={expanded}
        file={file}
        entireQuery={entireQuery}
        onExpand={expand}
        theme={theme}
        {...shown}
      />
    );
  }

  if ("error" in read) {
    return <Failed message={read.error} theme={theme} />;
  }

  return (
    <DiffBody
      diff={read}
      file={file}
      scrolls={false}
      entireQuery={entireQuery}
      onExpand={expand}
      theme={theme}
      {...shown}
    />
  );
}

// Rendered again only once what it's rendered with changes, as the text selection reaching into the
// file or leaving it does, and not as it changes in the group's other files.
export const GroupFileDiff = memo(FileOfGroup);
