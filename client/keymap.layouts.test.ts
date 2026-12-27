import { expect, test } from "vitest";

import { commandOf } from "./keymap";
import type { Command, Keys, Place } from "./keymap";

const plain = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };

test.each<[string, Place, Pick<Keys, "key" | "code">, Command | undefined]>([
  ["E with Caps Lock", "bar", { key: "E", code: "KeyE" }, "more"],
  ["Cyrillic у, on E's key", "bar", { key: "у", code: "KeyE" }, "more"],
  ["Cyrillic У with Caps Lock, on E's key", "lines", { key: "У", code: "KeyE" }, "more"],
  ["Dvorak's E, on D's key", "bar", { key: "e", code: "KeyD" }, "more"],
  ["Dvorak's E with Caps Lock, on D's key", "bar", { key: "E", code: "KeyD" }, "more"],
  ["Dvorak's period, on E's key", "bar", { key: ".", code: "KeyE" }, undefined],
  ["Cyrillic х, on ['s key", "bar", { key: "х", code: "BracketLeft" }, undefined],
  [
    "Devanagari क्ष, more than one character, on E's key",
    "bar",
    { key: "क्ष", code: "KeyE" },
    "more",
  ],
  ["a € on E's key, which isn't a letter", "bar", { key: "€", code: "KeyE" }, undefined],
  ["a dead key, on E's key", "bar", { key: "Dead", code: "KeyE" }, undefined],
  ["German ü, on ['s key", "panel", { key: "ü", code: "BracketLeft" }, "olderCommit"],
  ["German +, on ]'s key", "panel", { key: "+", code: "BracketRight" }, "newerCommit"],
  ["German [, on 8's key, with AltGr", "panel", { key: "[", code: "Digit8" }, "olderCommit"],
  ["Cyrillic х, on ['s key", "panel", { key: "х", code: "BracketLeft" }, "olderCommit"],
  ["French ^, dead, on ['s key", "panel", { key: "Dead", code: "BracketLeft" }, "olderCommit"],
  ["Hebrew ], on ['s key", "panel", { key: "]", code: "BracketLeft" }, "newerCommit"],
  ["Dvorak's /, on ['s key", "panel", { key: "/", code: "BracketLeft" }, "filter"],
  ["Bépo's z, on ['s key", "panel", { key: "z", code: "BracketLeft" }, undefined],
  ["Bépo's Z with Caps Lock, on ['s key", "panel", { key: "Z", code: "BracketLeft" }, undefined],
])("%s, in a %s, %o, gives %s", (_, place, press, command) => {
  expect(commandOf(place, { ...plain, ...press }, false)).toBe(command);
});

test("another character gives its command whichever way the keyboard types it, with Shift or without", () => {
  expect(commandOf("panel", { ...plain, key: "/", code: "Digit7", shiftKey: true }, true)).toBe(
    "filter",
  );
  expect(
    commandOf("panel", { ...plain, key: "?", code: "Slash", shiftKey: true }, true),
  ).toBeUndefined();
});

test("with Alt, a key gives another command or none, as it changes the character it types", () => {
  expect(
    commandOf("panel", { ...plain, key: "/", code: "Slash", altKey: true }, false),
  ).toBeUndefined();
  expect(
    commandOf("bar", { ...plain, key: "e", code: "KeyE", altKey: true }, false),
  ).toBeUndefined();
  expect(
    commandOf("bar", { ...plain, key: "Enter", code: "Enter", altKey: true }, false),
  ).toBeUndefined();
  expect(commandOf("find", { ...plain, key: "ç", code: "KeyC", altKey: true }, true)).toBe(
    "matchCase",
  );
});
