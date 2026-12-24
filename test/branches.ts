import * as fc from "fast-check";

// Some of what git takes in a branch's name that it or JSON quotes or escapes.
const unit = fc.constantFrom("a", "B", "é", "中", "😀", '"', "'", "#", "_");

// A branch's full name, under the prefix, as `refs/heads/`.
export function branchRef(prefix: string): fc.Arbitrary<string> {
  return fc
    .array(fc.string({ unit, minLength: 1, maxLength: 5 }), { minLength: 1, maxLength: 3 })
    .map((parts) => `${prefix}${parts.join("/")}`);
}
