import type { KeyLine } from "./key-list";

// What the keys for review comments do, as Better Diff's page in Paseo's settings lists them.
export const reviewKeyLines: readonly KeyLine[] = [
  { place: "lines", commands: ["comment"], does: "Comment on the selected lines" },
  {
    place: "panel",
    commands: ["review"],
    does: "Open the review, from anywhere in the panel, while comments are pending, or the branch has a pull request to review",
  },
  {
    place: "panel",
    commands: ["restore"],
    does: "Restore the review last sent to an agent, or the comment, from anywhere in the panel, while the bar under the diff can",
  },
  {
    place: "panel",
    commands: ["nextComment", "previousComment"],
    does: "Move to the next pending comment, or the one before, from anywhere in the panel",
  },
  {
    place: "comment",
    commands: ["nextComment", "previousComment"],
    does: "Move from a comment to the next, or the one before",
  },
  { place: "comment", commands: ["toLines"], does: "Move back to a comment's lines" },
  { place: "comment", commands: ["edit"], does: "Edit the comment" },
  { place: "comment", commands: ["delete"], does: "Delete the comment" },
  { place: "comment", commands: ["send"], does: "Send the comment to an agent, by itself" },
  {
    place: "underLine",
    commands: ["reviewed"],
    does: "Mark the file a comment or a thread is in as reviewed, or take that back",
  },
  {
    place: "underLine",
    commands: ["fileDown", "fileUp"],
    does: "Move from a comment or a thread to the next file's bar, or to its own file's",
  },
  {
    place: "message",
    commands: ["submit"],
    does: "In the review's message, press the review's first button, and once more to answer what that asks",
  },
  { place: "review", commands: ["submit"], does: "Do the same from anywhere in the review" },
  {
    place: "review",
    commands: ["submitOther"],
    does: "Press the review's second button, from anywhere in the review",
  },
  {
    place: "message",
    commands: ["intoList"],
    does: "Move from the end of the review's message to its verdict, or without one, to what it lists",
  },
  {
    place: "message",
    commands: ["intoNotices"],
    does: "Move from the start of the review's message to the links and buttons of what's said over it",
  },
  {
    place: "notices",
    commands: ["down", "up"],
    does: "Move from one of those to the next, and from the last back to the message, or to the one before",
  },
  {
    place: "verdict",
    commands: ["previousVerdict", "nextVerdict"],
    does: "Choose the review's verdict",
  },
  {
    place: "verdict",
    commands: ["down", "up"],
    does: "Move from the verdict to what the review lists, or back to the message",
  },
  {
    place: "verdict",
    commands: ["submit"],
    does: "On the verdict, do what Enter does in the review's message",
  },
  {
    place: "reviewItem",
    commands: ["down", "up"],
    does: "Move to the next comment or reply the review lists, and from the last to the review's buttons, or to the one before, and from the first to the verdict, or the message",
  },
  { place: "reviewItem", commands: ["show"], does: "Show the listed comment in its diff" },
  {
    place: "reviewItem",
    commands: ["edit"],
    does: "Edit the listed comment there, use a message also written in another window instead, or copy what's listed for a pull request the branch doesn't have now",
  },
  { place: "reviewItem", commands: ["delete"], does: "Delete the listed comment" },
  {
    place: "reviewItem",
    commands: ["send"],
    does: "Send a comment listed for another pull request than the branch has to an agent, by itself",
  },
  { place: "reviewItem", commands: ["discardReview"], does: "Discard the review" },
  {
    place: "footer",
    commands: ["up"],
    does: "Move from the review's buttons back to what it lists",
  },
];
