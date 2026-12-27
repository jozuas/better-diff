import * as fc from "fast-check";

import type { Mark, ReviewChange } from "../shared/review";
import { filePath } from "./file-names";

// Two paths, so that a file's often marked again, or any path.
const path = fc.oneof(fc.constantFrom("a.txt", "b.txt"), filePath);

// A file marked as reviewed, as one of few versions, so that a file's often marked as it was before,
// or again as another.
export const mark: fc.Arbitrary<Mark> = fc.record(
  {
    path,
    version: fc.constantFrom("100644 1111aaaa", "100644 2222bbbb", "none"),
    kept: fc.constantFrom("7777aaaa", "8888bbbb"),
  },
  { requiredKeys: ["path", "version"], noNullPrototype: true },
);

const marks = fc.array(mark, { maxLength: 3 });

// Any change of the files marked, as a view makes it.
export const markChange: fc.Arbitrary<ReviewChange> = fc.oneof(
  fc.record({ kind: fc.constant("mark" as const), marks }, { noNullPrototype: true }),
  fc.record(
    { kind: fc.constant("unmark" as const), paths: fc.array(path, { maxLength: 2 }), marks },
    { requiredKeys: ["kind", "paths"], noNullPrototype: true },
  ),
);
