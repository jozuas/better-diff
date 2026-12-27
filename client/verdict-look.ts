// How one of the verdicts looks where it's chosen.
type VerdictLook = "hovered" | "chosen" | "refused";

// The looks of a verdict, each over the one before it: under the pointer, chosen, and one the review can't
// be posted with now.
export function verdictLooks(is: Readonly<Record<VerdictLook, boolean>>): VerdictLook[] {
  return (["hovered", "chosen", "refused"] as const).filter((look) => is[look]);
}
