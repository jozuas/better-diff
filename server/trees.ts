import { inOwnIndex } from "./changes";
import { git } from "./git";

// The version of a file that isn't there, as of one deleted.
const noFile = "none";

// The versions of files, by path, each its mode and its blob, or a submodule's commit. Those that
// aren't there have none.
export type Versions = ReadonlyMap<string, string>;

export function versionIn(versions: Versions, path: string): string {
  return versions.get(path) ?? noFile;
}

// The versions git lists, each its mode, whatever's between, and its name, by what follows the tab.
export function versionsOf(output: Buffer, nameAt: 1 | 2): Versions {
  return new Map(
    output
      .toString()
      .split("\0")
      .slice(0, -1)
      .map((line) => {
        const tab = line.indexOf("\t");
        const fields = line.slice(0, tab).split(" ");

        return [line.slice(tab + 1), `${fields[0]} ${fields[nameAt]}`] as const;
      })
      // A directory at a file's path.
      .filter(([, version]) => !version.startsWith("040000 ")),
  );
}

// The versions of the files at the paths that the commit or the tree has.
export async function versionsInTree(
  directory: string,
  tree: string,
  paths: readonly string[],
  alternates?: readonly string[],
): Promise<Versions> {
  const listed = await git(directory, "ls-tree", [tree], paths, { alternates });

  return versionsOf(listed, 2);
}

// The entry of an index that has the file as the version, or takes it out where there's none.
function indexEntry(path: string, version: string, tree: string): string {
  return `${version === noFile ? `0 ${"0".repeat(tree.length)}` : version}\t${path}\0`;
}

// Writes the tree, but with each of the files as the version, in the object directory, with those of
// its objects the alternates haven't, and gives its hash.
export async function treeWith(
  directory: string,
  tree: string,
  versions: Versions,
  into: { store: string; alternates: readonly string[] },
): Promise<string> {
  const entries = [...versions].map(([path, version]) => indexEntry(path, version, tree));

  const written = await inOwnIndex(
    async (index) => {
      await git(directory, "read-tree", [tree], [], { index, ...into });
    },
    async (index) => {
      const input = Buffer.from(entries.join(""));

      // Stryker disable next-line ArrayDeclaration: git update-index takes no paths here.
      await git(directory, "update-index", ["--index-info"], [], { index, ...into, input });

      // Stryker disable next-line ArrayDeclaration: git write-tree takes no paths, and ignores any.
      const printed = await git(directory, "write-tree", [], [], { index, ...into });

      return printed.toString().trim();
    },
  );

  return written;
}
