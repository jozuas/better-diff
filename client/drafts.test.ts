import * as fc from "fast-check";
import { expect, test } from "vitest";

import { draftSaid, losesWords } from "./drafts";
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
  const { saves } = draftSaid(editorSaid.reply, { kept: undefined, text: "Done" }, false);

  expect(saves).toBe("Reply");
  expect(draftSaid(editorSaid.comment, { kept: undefined, text: "" }, false).saves).toBe("Comment");
  expect(draftSaid(editorSaid.reply, { kept: "", text: "Done" }, true).saves).toBe("Save");
});

test("the button that leaves it asks whether to discard what's written once it's pressed, as one that discards does", () => {
  const draft = { kept: undefined, text: "Done" };

  expect(draftSaid(editorSaid.reply, draft, false).leaves).toStrictEqual({
    label: "Cancel",
    name: editorSaid.reply.cancel,
    look: "plain",
  });
  expect(draftSaid(editorSaid.reply, draft, true).leaves).toStrictEqual({
    label: "Discard draft?",
    name: "Discard draft?",
    look: "armed",
  });
});
