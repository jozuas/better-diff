import * as fc from "fast-check";
import { expect, test } from "vitest";

import { draftSaid, losesWords, saving } from "./drafts";
import { editorSaid } from "./review-text";

const blank = fc.string({ unit: fc.constantFrom(" ", "\t", "\n", "\r") });
const words = fc.string({ unit: "binary", minLength: 1 }).filter((text) => text.trim() !== "");

test("leaving a new comment loses what's written of it, unless that's only whitespace", () => {
  fc.assert(
    fc.property(words, (text) => {
      expect(losesWords({ kept: undefined, text })).toBe(true);
    }),
  );
  fc.assert(
    fc.property(blank, fc.option(words, { nil: undefined }), (text, kept) => {
      expect(losesWords({ kept, text })).toBe(false);
    }),
  );
});

test("leaving an edit loses what's written of it only once it's no longer what was kept, whatever the whitespace around it", () => {
  fc.assert(
    fc.property(words, blank, blank, words, (kept, before, after, more) => {
      expect(losesWords({ kept, text: `${before}${kept}${after}` })).toBe(false);
      expect(losesWords({ kept, text: `${kept}${more}` })).toBe(true);
    }),
  );
});

test("the button that saves a new comment or reply says what it is, and an edit's says Save", () => {
  const { saves } = draftSaid(editorSaid.reply, { kept: undefined, text: "Done" }, false, false);

  expect(saves).toBe("Add reply");
  expect(draftSaid(editorSaid.comment, { kept: undefined, text: "" }, false, false).saves).toBe(
    "Comment",
  );
  expect(draftSaid(editorSaid.reply, { kept: "", text: "Done" }, true, false).saves).toBe("Save");
});

// What the button says that has a reply resolve its thread, if there's one.
function resolves(kept: string | undefined, canResolve: boolean): string | undefined {
  return draftSaid(editorSaid.reply, { kept, text: "Done" }, false, canResolve).resolves;
}

test("where a reply can resolve its thread, a button that has it do says so, and it's saved so only where that's asked", () => {
  const { resolving: none } = { resolving: undefined };

  expect([resolves(undefined, true), resolves("Hm", true), resolves("Hm", false)]).toStrictEqual([
    "Reply and resolve",
    "Save and resolve",
    undefined,
  ]);
  expect([
    saving("plainly", "resolving", true),
    saving("plainly", "resolving", false),
  ]).toStrictEqual(["resolving", "plainly"]);
  expect(saving("plainly", none, true)).toBe("plainly");
});

test("the button that leaves it asks whether to discard what's written once it's pressed, as one that discards does", () => {
  const draft = { kept: undefined, text: "Done" };

  expect(draftSaid(editorSaid.reply, draft, false, false).leaves).toStrictEqual({
    label: "Cancel",
    name: editorSaid.reply.cancel,
    look: "plain",
  });
  expect(draftSaid(editorSaid.reply, draft, true, false).leaves).toStrictEqual({
    label: "Discard draft?",
    name: "Discard draft?",
    look: "armed",
  });
});
