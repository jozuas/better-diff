import * as fc from "fast-check";
import { expect, test } from "vitest";

import { draftSaid, leavingDraft, losesWords, resolvesOnce, savedBy } from "./drafts";
import type { DraftSaid, SavesOtherwise } from "./drafts";
import { editorSaid } from "./review-text";

const blank = fc.string({ unit: fc.constantFrom(" ", "\t", "\n", "\r") });
const { otherwise: none } = { otherwise: undefined };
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

test("what loses nothing is left at once, and else it's asked first, and left once that's answered", () => {
  fc.assert(
    fc.property(words, fc.boolean(), fc.boolean(), (text, asks, answers) => {
      expect(leavingDraft({ kept: text, text }, asks, answers)).toBe("leaves");
      expect(leavingDraft({ kept: undefined, text }, false, answers)).toBe("asks");
      expect(leavingDraft({ kept: undefined, text }, true, true)).toBe("leaves");
      expect(leavingDraft({ kept: undefined, text }, true, false)).toBe("nothing");
    }),
  );
});

test("the button that saves a new comment or reply, or finishes one, says what it is, and an edit's says Save", () => {
  const { saves: isAdded } = draftSaid(
    editorSaid.reply,
    { kept: undefined, text: "Done" },
    false,
    none,
  );

  expect(isAdded).toBe("Add reply");
  expect(draftSaid(editorSaid.comment, { kept: undefined, text: "" }, false, none).saves).toBe(
    "Comment",
  );
  expect(
    [true, false].map((isUnfinished) => {
      const draft = { kept: "", isUnfinished, text: "Done" };

      return draftSaid(editorSaid.reply, draft, true, none).saves;
    }),
  ).toStrictEqual(["Add reply", "Save"]);
});

const resolving = { command: "saveAndResolve", save: () => {} } as const;
const unresolving = { command: "saveUnresolving", save: () => {} } as const;

// The button that saves a reply otherwise, by what it said as it was kept, where it's an edit.
function says(
  kept: string | undefined,
  otherwise: SavesOtherwise | undefined,
): DraftSaid["otherwise"] {
  return draftSaid(editorSaid.reply, { kept, text: "Done" }, false, otherwise).otherwise;
}

test("where a reply can be saved otherwise than with what's chosen of its thread, a button says how", () => {
  expect([
    says(undefined, resolving),
    says("Hm", resolving),
    says("Hm", unresolving),
  ]).toStrictEqual([
    { ...resolving, does: "Reply and resolve" },
    { ...resolving, does: "Save and resolve" },
    { ...unresolving, does: "Save, don't resolve" },
  ]);
  expect(says("Hm", none)).toBeUndefined();
});

const typed = { code: "", isComposing: false, keyCode: 13, altKey: false, metaKey: false };
const enter = { ...typed, key: "Enter", ctrlKey: false, shiftKey: false };
const withCtrl = { ...enter, ctrlKey: true };

function plainly(): void {}

// The keys that save what's written, by what they hold beside Enter, and what each does where it can be
// saved so otherwise.
function saves(otherwise: SavesOtherwise | undefined, saveable = true): unknown[] {
  return [enter, withCtrl, { ...withCtrl, shiftKey: true }, { ...enter, shiftKey: true }].map(
    (key) => savedBy(key, false, { plainly, otherwise, saveable }),
  );
}

const nothing = { save: undefined };

test("a draft's saved by Enter with what's chosen of its thread, and by Ctrl+Enter, or Ctrl+Shift+Enter, otherwise, where that's the other way, and Shift+Enter types", () => {
  const plain = { save: plainly };

  expect(saves(none)).toStrictEqual([plain, plain, nothing, undefined]);
  expect(saves(resolving)).toStrictEqual([plain, { save: resolving.save }, nothing, undefined]);
  expect(saves(unresolving)).toStrictEqual([plain, plain, { save: unresolving.save }, undefined]);
});

test("a reply saved resolves its thread once posted where that's asked for, or chosen already and not taken back", () => {
  expect([
    resolvesOnce(plainly, none),
    resolvesOnce(plainly, resolving),
    resolvesOnce(resolving.save, resolving),
    resolvesOnce(plainly, unresolving),
    resolvesOnce(unresolving.save, unresolving),
  ]).toStrictEqual([false, false, true, true, false]);
});

test("nothing's saved while nothing's written, or by a key an input method takes", () => {
  expect(saves(unresolving, false)).toStrictEqual([nothing, nothing, nothing, undefined]);
  expect(
    [enter, withCtrl].map((key) =>
      savedBy({ ...key, isComposing: true }, false, {
        plainly,
        otherwise: resolving,
        saveable: true,
      }),
    ),
  ).toStrictEqual([undefined, undefined]);
});

test("the button that leaves it asks whether to discard what's written once it's pressed, as one that discards does", () => {
  const draft = { kept: undefined, text: "Done" };

  expect(draftSaid(editorSaid.reply, draft, false, none).leaves).toStrictEqual({
    label: "Cancel",
    name: editorSaid.reply.cancel,
    look: "plain",
  });
  expect(draftSaid(editorSaid.reply, draft, true, none).leaves).toStrictEqual({
    label: "Discard draft?",
    name: "Discard draft?",
    look: "armed",
  });
});
