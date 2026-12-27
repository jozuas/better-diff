import type { Keys } from "./keymap";
import { readIn } from "./read-in";

// What a key pressed after Enter saved something is: the first typed, which `waits` until it's told from
// typing to do what it does, `typed` on, which does nothing, `over`, as typing is by then, so that it and
// those after it do what they do, or `other`, which does what it does though more may be typed on.
export type TypedOn = "waits" | "typed" | "over" | "other";

type Pressed = Pick<Keys, "key" | "ctrlKey" | "metaKey">;

// How many milliseconds after a key typed typing's over, unless another's typed.
const pause = 500;

// How many the first key typed waits for another, after which it's a command.
export const settlesIn = 300;

// Whether the key types a character, or takes back the one typed.
function types({ key, ctrlKey, metaKey }: Pressed): boolean {
  return !ctrlKey && !metaKey && (/^.$/u.test(key) || key === "Backspace");
}

// Whether the key moves on from what's been saved, as nobody types on with one.
function movesOn({ key }: Pressed): boolean {
  return key === "Escape" || key.startsWith("Arrow");
}

// What each key pressed is once Enter has saved what was typed, `saved` and `at` being milliseconds
// of the same clock: whoever took Enter for the end of a paragraph types on. The first key typed may be a
// command all the same, which another typed after it tells it isn't, but for itself again, as nobody saw it
// do anything. Where what was typed in went while someone was `typing`, none is. Enter does what it does,
// but once something's been typed on, as it's typed then too, and right after it saved that, as the second
// of two quick presses.
export function typedOnAfter(
  saved: number,
  typing: boolean,
): (pressed: Pressed, at: number) => TypedOn {
  let last = saved;
  let isTyping = typing;
  let first: string | undefined;

  function isTyped(pressed: Pressed): boolean {
    return types(pressed) || ((isTyping || first !== undefined) && pressed.key === "Enter");
  }

  return (pressed, at) => {
    if (at - last >= pause || movesOn(pressed)) {
      return "over";
    }

    if (!isTyped(pressed)) {
      return pressed.key === "Enter" && at - saved < readIn ? "typed" : "other";
    }

    last = at;
    first ??= pressed.key;
    isTyping ||= pressed.key !== first;

    return isTyping ? "typed" : "waits";
  };
}
