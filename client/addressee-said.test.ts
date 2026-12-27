import { expect, test } from "vitest";

import { messageText, misaddressed } from "./addressee-said";

test("the box for the message says whom it's for, and to an agent, what that's asked where it's left empty", () => {
  const { to: unknown } = { to: undefined };
  const toAgent = { to: "To an agent", label: "Message for the agent", hint: "Please." };

  expect([
    messageText(unknown, "Please."),
    messageText("agent", "Please."),
    messageText(12, "Please."),
  ]).toStrictEqual([
    toAgent,
    toAgent,
    {
      to: "To #12",
      label: "Message for pull request #12",
      hint: "Message for pull request #12",
    },
  ]);
});

test("where the review goes to another than its message was written to, that's said by whom that was", () => {
  const { messageTo: nobody } = { messageTo: undefined };

  expect([
    misaddressed(nobody, "agent"),
    misaddressed("agent", "agent"),
    misaddressed(12, 12),
    misaddressed(12, "agent"),
    misaddressed("agent", 12),
    misaddressed(12, 13),
  ]).toStrictEqual([
    [],
    [],
    [],
    ["With your message to #12"],
    ["With your message to an agent"],
    ["With your message to #12"],
  ]);
});
