import type { BeingWritten } from "./being-written";
import type { FileInto } from "./focus-into";
import { isShown } from "./groups";
import type { Open } from "./groups";
import type { DraftPlace } from "./starting";

// How many milliseconds the box of what's being written has to show again, once focus is lost as it
// went, before that's given up: while nothing's known to show it, as what's changed may still be to be
// read again, and once a diff does, or may, which is to be read.
export const whileUnknown = 1500;
const whileOpening = 5000;

// How many a diff that's open has to show it, before its file's opened again as the branch's, as what's
// selected in Commits may be a commit that hasn't its line.
const whileOpen = 1000;

// A file to open, after so many milliseconds.
export interface Opens {
  file: FileInto;
  after: number;
}

// What has the box show again, if anything does, and how many milliseconds it has to.
interface Lost {
  opens: Opens | undefined;
  patience: number;
}

// The same, of what's being written, as what's open shows it no more: under a line, in the file whose
// diff shows that now, while what's written where it's listed isn't opened anywhere. None at all once
// nothing's being written.
export function lostFor(
  writing: BeingWritten | undefined,
  { fileOf, isReading }: Pick<DraftPlace, "fileOf" | "isReading">,
  open: Open | undefined,
): Lost {
  if (writing === undefined) {
    return { opens: undefined, patience: 0 };
  }

  if (writing.where !== "line") {
    return { opens: undefined, patience: whileUnknown };
  }

  const file = fileOf(writing);

  if (file === undefined) {
    return { opens: undefined, patience: isReading(writing) ? whileOpening : whileUnknown };
  }

  const after = isShown(open, file.group, file.path) ? whileOpen : 0;

  return { opens: { file, after }, patience: whileOpening };
}
