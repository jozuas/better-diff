import type { Keys } from "./keymap";
import { readIn } from "./read-in";

// What a key pressed after Enter saved something is: `typed` on, which does nothing, `over`, as typing
// is by then, so that it and those after it do what they do, or `other`, which does what it does
// though more may be typed on.
export type TypedOn = "typed" | "over" | "other";

type Pressed = Pick<Keys, "key" | "ctrlKey" | "metaKey">;

// How many milliseconds after a key typed typing's over, unless another's typed.
const pause = 500;

// Whether the key types a character, or takes back the one typed.
function types({ key, ctrlKey, metaKey }: Pressed): boolean {
  return !ctrlKey && !metaKey && (/^.$/u.test(key) || key === "Backspace");
}

// Whether the key moves on from what's been saved, as nobody types on with one.
function movesOn({ key }: Pressed): boolean {
  return key === "Escape" || key.startsWith("Arrow");
}

// What each key pressed is once Enter has saved what was typed, `saved` and `at` being milliseconds
// of the same clock: whoever took Enter for the end of a paragraph types on. Enter does what it does,
// but once something's been typed on, as it's typed then too, and right after it saved that, as the
// second of two quick presses. A key pressed again and again, as it did nothing, does what it does once
// typing would be over after its first press: no word has one three times in a row.
export function typedOnAfter(saved: number): (pressed: Pressed, at: number) => TypedOn {
  let last = saved;
  let typed: { key: string; since: number } | undefined;

  function isTyped(pressed: Pressed): boolean {
    return types(pressed) || (typed !== undefined && pressed.key === "Enter");
  }

  return (pressed, at) => {
    const first = typed?.key === pressed.key ? typed.since : undefined;

    if (at - (first ?? last) >= pause || movesOn(pressed)) {
      return "over";
    }

    if (!isTyped(pressed)) {
      return pressed.key === "Enter" && at - saved < readIn ? "typed" : "other";
    }

    typed = { key: pressed.key, since: first ?? at };
    last = at;

    return "typed";
  };
}
