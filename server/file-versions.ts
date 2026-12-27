import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { FileChanged } from "../shared/pull-threads";
import type { fileVersionsRpc } from "../shared/snapshots";
import { hashOf, reaches } from "./commits";
import { worktreeNow } from "./snapshots";
import { versionIn, versionsInTree } from "./trees";
import type { Versions } from "./trees";

// The versions of the files at the paths that the worktree has.
export async function versionsNow(directory: string, paths: readonly string[]): Promise<Versions> {
  const { tree, stores } = await worktreeNow(directory);
  const versions = await versionsInTree(directory, tree, paths, stores);

  return versions;
}

export async function readVersions({
  directory,
  paths,
}: RpcInput<typeof fileVersionsRpc>): Promise<RpcOutput<typeof fileVersionsRpc>> {
  const versions = await versionsNow(directory, paths);

  return { versions: paths.map((path) => versionIn(versions, path)) };
}

// The versions of the files that the pull request's commit has, where HEAD has commits that it hasn't,
// and it's here to tell.
async function versionsPushed(
  directory: string,
  { head, pull }: Record<"head" | "pull", string>,
  paths: readonly string[],
): Promise<Versions | undefined> {
  const pushed = await hashOf(directory, pull);

  if (pushed === undefined || (await reaches(directory, pushed, head))) {
    return undefined;
  }

  const versions = await versionsInTree(directory, pushed, paths);

  return versions;
}

// A thread's file, by the thread's ID, as it was, by its version then, as worktree.versions gives it.
interface FileThen {
  id: string;
  path: string;
  version: string;
}

// How the threads' files have changed in the worktree since they were as given, by the threads' IDs,
// where that's not on GitHub: as it isn't committed, or as HEAD's commits that the pull request hasn't
// changed them.
export async function changesOnlyHere(
  directory: string,
  commits: Record<"head" | "pull", string>,
  files: readonly FileThen[],
): Promise<ReadonlyMap<string, FileChanged>> {
  if (files.length === 0) {
    return new Map();
  }

  const paths = files.map(({ path }) => path);

  const [now, inHead, inPull] = await Promise.all([
    versionsNow(directory, paths),
    versionsInTree(directory, commits.head, paths),
    versionsPushed(directory, commits, paths),
  ]);

  return new Map(
    files.flatMap(({ id, path, version }): [string, FileChanged][] => {
      const here = versionIn(now, path);

      if (here === version) {
        return [];
      }

      if (here !== versionIn(inHead, path)) {
        return [[id, "uncommitted"]];
      }

      return inPull !== undefined && here !== versionIn(inPull, path) ? [[id, "unpushed"]] : [];
    }),
  );
}
