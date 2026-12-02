// What git status's fields say besides the files it lists in a group: the commit HEAD is at, and the
// files with merge conflicts.

// The header git status starts with, with --branch, which names the commit HEAD is at, or
// "(initial)" while it has none.
const headHeader = "# branch.oid ";

// The commit HEAD is at, as git status's header names it: none while it has none.
export function headOf(fields: readonly string[]): string | null {
  const header = fields.find((field) => field.startsWith(headHeader));
  // Stryker disable next-line OptionalChaining: git status with --branch always has the header.
  const oid = header?.slice(headHeader.length);

  return oid === "(initial)" ? null : (oid ?? null);
}

// The paths of the files with merge conflicts git status's fields list: each after ten fields.
export function unmergedOf(fields: readonly string[]): string[] {
  return fields.flatMap((field) =>
    field.startsWith("u ") ? [field.split(" ").slice(10).join(" ")] : [],
  );
}
