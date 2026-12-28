// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useState } from "react";
import { Platform } from "react-native";

import { useReadable, wasKeyed } from "./answering";
import { startsText, takesText } from "./key-events";
import { useKeys, useListener } from "./keyboard";
import type { PageKeyboardEvent } from "./keyboard";
import type { Keys } from "./keymap";
import { settlesIn, typedOnAfter } from "./typed-on";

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

type Pressed = Pick<PageKeyDown, keyof Keys>;

interface PressedAgain extends Pressed {
  bubbles: true;
  cancelable: true;
}

declare const KeyboardEvent: new (type: "keydown", pressed: PressedAgain) => PageKeyDown;

declare const document: {
  readonly activeElement: { dispatchEvent: (event: PageKeyDown) => void } | null;
};

// Presses the key again, on what has focus now, for what hears keys on the page to do what it does.
function pressAgain({ key, code, shiftKey, altKey, ctrlKey, metaKey }: Pressed): void {
  const pressed = { key, code, shiftKey, altKey, ctrlKey, metaKey };

  document.activeElement?.dispatchEvent(
    new KeyboardEvent("keydown", { ...pressed, bubbles: true, cancelable: true }),
  );
}

let stop: (() => void) | undefined;

interface TypedBefore {
  // When Enter was pressed, as its event has it, or if it wasn't, now.
  saved?: number;
  // Whether someone was still typing, as what they typed in went by itself.
  typing?: boolean;
}

// Has keys typed on do nothing, once Enter has saved what was typed: what would be the rest of a sentence
// isn't taken for commands. The first does what it does once no other has come after it. Typed into a text
// field, as focus has moved on to one, they're typed there. Nor once the pointer's pressed, as whoever
// pressed it types on no more.
export function ignoreTypedOn({
  saved = performance.now(),
  typing = false,
}: TypedBefore = {}): void {
  if (Platform.OS !== "web") {
    return;
  }

  const typedOn = typedOnAfter(saved, typing);
  let waits: ReturnType<typeof setTimeout> | undefined;

  function giveUp(): void {
    if (waits !== undefined) {
      clearTimeout(waits);
    }
  }

  function hear(event: PageKeyDown): void {
    const typed = takesText(event.target) ? "over" : typedOn(event, event.timeStamp);

    if (typed === "over") {
      stop?.();
    } else if (typed === "waits") {
      waits ??= setTimeout(() => {
        stop?.();
        pressAgain(event);
      }, settlesIn);
    } else if (typed === "typed") {
      giveUp();
    }

    if (typed === "waits" || typed === "typed") {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function stopHearing(): void {
    stop?.();
  }

  stopHearing();
  window.addEventListener("keydown", hear, true);
  window.addEventListener("pointerdown", stopHearing, true);
  stop = () => {
    giveUp();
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

// Calls the latest listener, if there's one, as a key pressed in the element with the id, with focus on
// what doesn't take text, starts some, which goes into what has focus once the listener has run, and what
// it changes shows. Nothing around the element hears the key, and what's in it that the key does something
// on, as G on a comment, does that instead.
export function useStartsText(id: string, listener: (() => void) | undefined): void {
  useListener(id, "keydown", (event) => {
    if (listener !== undefined && startsText(event)) {
      event.stopPropagation();
      listener();
    }
  });
}
