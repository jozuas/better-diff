import type { PluginTheme } from "@getpaseo/plugin";
import type { ReactElement } from "react";

import type { PullThread } from "../shared/pull-threads";
import { GitHubLink } from "./github-link";
import { pageOf } from "./thread-said";

interface ThreadLinkProps {
  // The ID of the element it's in, by which its key follows it.
  id: string;
  thread: PullThread;
  bare?: boolean;
  theme: PluginTheme;
}

// Opens the thread on GitHub.
export function ThreadLink({ thread, ...link }: ThreadLinkProps): ReactElement {
  return <GitHubLink href={pageOf(thread)} label="Open thread on GitHub" {...link} />;
}
