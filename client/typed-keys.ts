// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useState } from "react";
import { Platform } from "react-native";

import { useReadable, wasKeyed } from "./answering";
import { takesText } from "./key-events";
import { useKeys } from "./keyboard";
import type { PageKeyboardEvent } from "./keyboard";
import { typedOnAfter } from "./typed-on";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageKeyDown extends PageKeyboardEvent {
  stopImmediatePropagation: () => void;
}

interface TypedEvents {
  keydown: PageKeyDown;
  pointerdown: unknown;
}

type Listener = <Type extends keyof TypedEvents>(
  type: Type,
  listener: (event: TypedEvents[Type]) => void,
  capture: true,
) => void;

declare const window: {
  addEventListener: Listener;
  removeEventListener: Listener;
};

declare const performance: { now: () => number };

let stop: (() => void) | undefined;

// Has keys typed on do nothing, once Enter has saved what was typed, pressed at the time its event
// has, or just now: what would be the rest of a sentence isn't taken for commands. Typed into a text field, as
// focus has moved on to one, they're typed there. Nor once the pointer's pressed, as whoever pressed it
// types on no more.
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

  function stopHearing(): void {
    stop?.();
  }

  stopHearing();
  window.addEventListener("keydown", hear, true);
  window.addEventListener("pointerdown", stopHearing, true);
  stop = () => {
    window.removeEventListener("keydown", hear, true);
    window.removeEventListener("pointerdown", stopHearing, true);
    stop = undefined;
  };
}

// Has the keys that press what has focus do nothing in the element with the id that opens with the
// caller, where that `waits` and a key opened it, until it has shown for long enough to be read.
export function useReadFirst(id: string, waits: boolean | undefined): void {
  const [asked, setAsked] = useState(() => (waits === true && wasKeyed() ? id : undefined));
  const isReadable = useReadable(asked);

  if (isReadable) {
    setAsked(undefined);
  }

  useKeys(id, ({ key }) => asked !== undefined && (key === "Enter" || key === " "), true);
}
