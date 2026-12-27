import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

import { openFile } from "./panel";
import { agentItem } from "./review";
import { answerGitHub, buttonIn, noteField, onLine, onSide, threadBy, threadOf } from "./threads";

// A thread by grace, and one by linus.
export function threads(): Parameters<typeof answerGitHub>[1] {
  return [
    { thread: threadBy("grace"), place: onLine(2) },
    { thread: threadBy("linus"), place: onSide("new", 5) },
  ];
}

export async function openA(page: Page, app: { openPanel: () => Promise<void> }): Promise<void> {
  await app.openPanel();
  await openFile(page, "MODIFIED FILES (1)", "a.txt");
}

// Sends the thread to the agent, from its button under its line, with a note, if it says anything.
export async function send(page: Page, thread: string, agent: string, note = ""): Promise<void> {
  await buttonIn(threadOf(page, thread), "Send to agent").click();
  await noteField(page).fill(note);
  await agentItem(page, agent).click();
  await expect(noteField(page)).toHaveCount(0);
}
