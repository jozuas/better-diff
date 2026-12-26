// Forty lines, each with its number, some of them changed.
export function lines(changed: readonly number[] = []): string {
  return Array.from(
    { length: 40 },
    (_, index) => `${changed.includes(index + 1) ? "changed" : "line"} ${index + 1}\n`,
  ).join("");
}
