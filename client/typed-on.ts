import type { Keys } from "./keymap";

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
// but once something's been typed on, as it's typed then too.
export function typedOnAfter(saved: number): (pressed: Pressed, at: number) => TypedOn {
  let last = saved;
  let typing = false;

  function isTyped(pressed: Pressed): boolean {
    return types(pressed) || (typing && pressed.key === "Enter");
  }

  return (pressed, at) => {
    if (at - last >= pause || movesOn(pressed)) {
      return "over";
    }

    if (!isTyped(pressed)) {
      return "other";
    }

    last = at;
    typing = true;

    return "typed";
  };
}
