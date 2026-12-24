import type { RpcInput, RpcOutput } from "@getpaseo/plugin";

import type { committedNumberingRpc } from "../shared/comparison";
import type { LineMap } from "../shared/diff";
import { hashOf } from "./commits";
import { betweenOf, listCommittedFiles, readOfEach } from "./committed";
import { lineMapOf } from "./line-map";
import { uncommittedOf, uncommittedSince } from "./uncommitted";

type Input = RpcInput<typeof committedNumberingRpc>;

// A file of a commit, as HEAD has it: by its path in the commit, the one HEAD has it at, and how the
// diff from the commit to HEAD numbers its lines, where that changes it.
interface InHead {
  path: string;
  headPath: string;
  since: { toHead?: LineMap };
}

// The files of the commit at the paths, as HEAD has them, at the commit `head`, but for those whose
// diff from the one to the other numbers no lines, or can't be read.
async function filesInHead(
  { directory, to, paths, hideWhitespace }: Input,
  head: string,
): Promise<InHead[]> {
  const { files } = await listCommittedFiles({ directory, from: to, to: head });

  // Stryker disable next-line MethodExpression: only saves reading the changes of files at other paths, which number none of these.
  const changed = files.filter(({ path, renamedFrom }) => paths.includes(renamedFrom ?? path));

  const read = await readOfEach(
    directory,
    await betweenOf(directory, to, head),
    changed,
    hideWhitespace,
    lineMapOf,
  );

  return paths.flatMap((path): InHead[] => {
    const at = changed.findIndex((file) => (file.renamedFrom ?? file.path) === path);
    const file = read[at];

    if (file === undefined) {
      return [{ path, headPath: path, since: {} }];
    }

    return file.read === undefined
      ? []
      : [{ path, headPath: file.path, since: { toHead: file.read } }];
  });
}

// How the review numbers the lines of the committed diffs of the files at the paths, which go to the
// commit, by path: those HEAD still has by the diff from the commit to HEAD, and then as
// uncommittedOf has it, by the file's uncommitted changes as uncommittedSince reads them, with the
// path HEAD has it at where they rename it. Of none while HEAD has no commit, or where it moves as
// they're read.
export async function readNumbering(
  input: Input,
): Promise<RpcOutput<typeof committedNumberingRpc>> {
  const { directory, hideWhitespace } = input;
  const head = await hashOf(directory, "HEAD");

  if (head === undefined) {
    return { numbered: [] };
  }

  const files = await filesInHead(input, head);
  const headPaths = files.map(({ headPath }) => headPath);
  const read = await uncommittedSince(directory, head, headPaths, hideWhitespace);

  if (read === undefined) {
    return { numbered: [] };
  }

  return {
    numbered: files.flatMap(({ path, headPath, since }) => {
      const review = uncommittedOf(read, headPath);

      if (review === undefined) {
        return [];
      }

      const numbered = { ...review, ...since };

      return [[path, review.path === headPath ? numbered : { ...numbered, headPath }]];
    }),
  };
}
