import type { KeyLine } from "./key-list";

// What the keys in a pull request's overview do, as Better Diff's page in Paseo's settings lists them.
export const overviewKeyLines: readonly KeyLine[] = [
  {
    place: "overview",
    commands: ["down", "up"],
    does: "Move to the next of the overview's reviews, or on into the files' bars, or to the one before",
  },
  {
    place: "overview",
    commands: ["fileDown", "fileUp"],
    does: "Move to the first file's bar",
  },
  { place: "overview", commands: ["out"], does: "Move back to what's open in the sidebar" },
  {
    place: "overview",
    commands: ["into"],
    does: "From the pull request, move into what's changed since your review, while anything is",
  },
  {
    place: "overview",
    commands: ["more"],
    does: "Show all of the description, or of the review's message, and what's folded in it, or only its start",
  },
  {
    place: "overview",
    commands: ["onGitHub"],
    does: "Open the pull request, or the review, on GitHub",
  },
];
