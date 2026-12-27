import type { KeyLine } from "./key-list";

// What the keys for a pull request and its threads do, as Better Diff's page in Paseo's settings lists
// them.
export const threadKeyLines: readonly KeyLine[] = [
  {
    place: "panel",
    commands: ["nextThread", "previousThread"],
    does: "Move to the next unresolved thread, or the one before, from anywhere in the panel",
  },
  {
    place: "panel",
    commands: ["sendThreads"],
    does: "Send the unresolved threads that aren't with an agent to one, from anywhere in the panel",
  },
  {
    place: "thread",
    commands: ["nextThread", "previousThread"],
    does: "Move from a thread to the next, or the one before",
  },
  { place: "thread", commands: ["reply", "comment"], does: "Reply to the thread" },
  {
    place: "reply",
    commands: ["saveAndResolve"],
    does: "Save the reply being written, and have it resolve its thread once it's posted",
  },
  {
    place: "reply",
    commands: ["saveUnresolving"],
    does: "Save an edit of a reply that's to resolve its thread, and have it not do that",
  },
  { place: "thread", commands: ["resolve"], does: "Resolve the thread, or unresolve it" },
  { place: "thread", commands: ["send"], does: "Send the thread to an agent" },
  { place: "thread", commands: ["openAgent"], does: "Open the agent the thread was sent to" },
  {
    place: "thread",
    commands: ["unfold"],
    does: "Unfold a resolved thread, or show all of a long one, and what its comments have folded",
  },
  {
    place: "thread",
    commands: ["fold"],
    does: "Fold what's been unfolded in the thread's comments, or else move back to the thread in the sidebar, while that lists it, or else fold a resolved one, or move back to a folded or unresolved one's lines",
  },
  { place: "thread", commands: ["toLines"], does: "Move back to the thread's lines" },
  { place: "thread", commands: ["onGitHub"], does: "Open the thread on GitHub" },
  {
    place: "pullItem",
    commands: ["down", "up"],
    does: "In the pull request's tab, move to the next thing listed, or the one before, showing a thread in the diff",
  },
  {
    place: "pullItem",
    commands: ["groupDown", "groupUp"],
    does: "Move to the next section's heading, or the one before",
  },
  {
    place: "pullItem",
    commands: ["unfold"],
    does: "Expand a section, or a review, or move from the pull request's bar into its overview, or from what's changed since your review into that",
  },
  { place: "pullItem", commands: ["fold"], does: "Collapse a section, or a review" },
  {
    place: "pullItem",
    commands: ["onGitHub"],
    does: "Open the pull request, or the review, on GitHub",
  },
  {
    place: "threadItem",
    commands: ["down", "up"],
    does: "Move from a listed thread to the next, or the one before, showing it in the diff",
  },
  {
    place: "threadItem",
    commands: ["groupDown", "groupUp"],
    does: "Move from a listed thread to the next section's heading, or the one before",
  },
  {
    place: "threadItem",
    commands: ["show"],
    does: "Move into the listed thread in the diff, or unfold it, and what its comments have folded, where no diff shows it",
  },
  {
    place: "threadItem",
    commands: ["fold"],
    does: "Fold what's been unfolded in the listed thread's comments, or else the thread",
  },
  { place: "threadItem", commands: ["reply", "comment"], does: "Reply to the listed thread" },
  {
    place: "threadItem",
    commands: ["resolve"],
    does: "Resolve the listed thread, or unresolve it",
  },
  { place: "threadItem", commands: ["send"], does: "Send the listed thread to an agent" },
  {
    place: "threadItem",
    commands: ["openAgent"],
    does: "Open the agent the listed thread was sent to",
  },
  { place: "threadItem", commands: ["onGitHub"], does: "Open the listed thread on GitHub" },
  {
    place: "sendNote",
    commands: ["down", "up"],
    does: "Choose the next agent to send to, or the one before",
  },
];
