// Stryker disable all: this module imports react-native, which Vitest can't load.
import { Platform } from "react-native";

import { takesText } from "./key-events";
import type { PageKeyboardEvent } from "./keyboard";
import { typedOnAfter } from "./typed-on";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageKeyDown extends PageKeyboardEvent {
  stopImmediatePropagation: () => void;
}

type KeyDownListener = (
  type: "keydown",
  listener: (event: PageKeyDown) => void,
  capture: true,
) => void;

declare const window: {
  addEventListener: KeyDownListener;
  removeEventListener: KeyDownListener;
};

declare const performance: { now: () => number };

let stop: (() => void) | undefined;

// Has keys typed on do nothing, once Enter has saved what was typed, pressed at the time its event
// has, or just now: what would be the rest of a sentence isn't taken for commands. Typed into a text field, as
// focus has moved on to one, they're typed there.
export function ignoreTypedOn(saved = performance.now()): void {
  if (Platform.OS !== "web") {
    return;
  }

  const typedOn = typedOnAfter(saved);

  function hear(event: PageKeyDown): void {
    const typed = takesText(event.target) ? "over" : typedOn(event, event.timeStamp);

    if (typed === "typed") {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (typed === "over") {
      stop?.();
    }
  }

  stop?.();
  window.addEventListener("keydown", hear, true);
  stop = () => {
    window.removeEventListener("keydown", hear, true);
    stop = undefined;
  };
}
