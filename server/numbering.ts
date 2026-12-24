import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import { listedAt } from "../shared/comparison";
import type { committedNumberingRpc } from "../shared/comparison";
import type { LineMap } from "../shared/diff";
import { hashOf } from "./commits";
import { betweenOf, listCommittedFiles, readOfEach } from "./committed";
import { lineMapOf } from "./line-map";
import { uncommittedOf, uncommittedSince } from "./uncommitted";

type Input = RpcInput<typeof committedNumberingRpc>;

// A file of a commit, as another has it: by its path in the commit, the one the other has it at, and
// how the diff from the one to the other numbers its lines, where that changes it.
interface InOther {
  path: string;
  otherPath: string;
  lines: LineMap | undefined;
}

// The files of the commit at the paths, as the other commit has them, but for those whose diff from
// the one to the other numbers no lines, or can't be read.
async function filesIn(
  { directory, to, paths, hideWhitespace }: Input,
  other: string,
): Promise<InOther[]> {
  const { files } = await listCommittedFiles({ directory, from: to, to: other });

  // Stryker disable next-line MethodExpression: only saves reading the changes of files at other paths, which number none of these.
  const changed = files.filter(({ path, renamedFrom }) => paths.includes(renamedFrom ?? path));

  const read = await readOfEach(
    directory,
    await betweenOf(directory, to, other),
    changed,
    hideWhitespace,
    lineMapOf,
  );

  return paths.flatMap((path): InOther[] => {
    const at = changed.findIndex((file) => (file.renamedFrom ?? file.path) === path);
    const file = read[at];

    if (file === undefined) {
      return [{ path, otherPath: path, lines: undefined }];
    }

    return file.read === undefined ? [] : [{ path, otherPath: file.path, lines: file.read }];
  });
}

// How the merge base numbers a file's lines, and the commit it is.
interface InBase {
  commit: string;
  lines: LineMap;
}

// How the merge base, the commit `base`, numbers the lines of the files of the commit at the paths,
// by path and the one HEAD has the file at, where it has the file, as the one the branch changes to
// what HEAD has there.
async function numberingInBase(
  input: Input,
  base: string,
  head: string,
): Promise<(path: string, headPath: string) => InBase | undefined> {
  const [files, branch] = await Promise.all([
    filesIn(input, base),
    listCommittedFiles({ directory: input.directory, from: base, to: head }),
  ]);

  return (path, headPath) => {
    const file = files.find((each) => each.path === path);
    const { renamedFrom } = listedAt(branch.files, headPath);

    return file?.otherPath === (renamedFrom ?? headPath)
      ? { commit: base, lines: file.lines ?? [] }
      : undefined;
  };
}

// How the review numbers the lines of the committed diffs of the files at the paths, which go to the
// commit, by path: those HEAD still has by the diff from the commit to HEAD, and then as
// uncommittedOf has it, by the file's uncommitted changes as uncommittedSince reads them, with the
// path HEAD has it at where they rename it, and by the diff from the commit to the merge base, where
// that's given. Of none while HEAD has no commit, or where it moves as they're read.
export async function readNumbering(
  input: Input,
): Promise<RpcOutput<typeof committedNumberingRpc>> {
  const { directory, hideWhitespace, base } = input;
  const head = await hashOf(directory, "HEAD");

  if (head === undefined) {
    return { numbered: [] };
  }

  const [files, inBase] = await Promise.all([
    filesIn(input, head),
    base === undefined ? undefined : numberingInBase(input, base, head),
  ]);

  const headPaths = files.map(({ otherPath }) => otherPath);
  const read = await uncommittedSince(directory, head, headPaths, hideWhitespace);

  if (read === undefined) {
    return { numbered: [] };
  }

  return {
    numbered: files.flatMap(({ path, otherPath: headPath, lines: toHead }) => {
      const review = uncommittedOf(read, headPath);

      if (review === undefined) {
        return [];
      }

      const numbered = { ...review };

      if (review.path !== headPath) {
        numbered.headPath = headPath;
      }

      if (toHead !== undefined) {
        numbered.toHead = toHead;
      }

      const toBase = inBase?.(path, headPath);

      if (toBase !== undefined) {
        numbered.toBase = toBase;
      }

      return [[path, numbered]];
    }),
  };
}
