// What gives the versions of the files at the paths that the worktree has, in their order, to tell later
// whether they've changed.
export interface VersionReader {
  readVersions: (paths: readonly string[]) => Promise<{ versions: string[] }>;
}

// The versions the files at the paths are now, by their paths, for something that's about to be sent:
// none where they can't be read, which keeps nothing from being sent.
export async function versionsAt(
  { readVersions }: VersionReader,
  paths: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const each = [...new Set(paths)];
  const { versions } = await readVersions(each).catch(() => ({ versions: [] }));

  return new Map(versions.map((version, at) => [String(each[at]), version]));
}
