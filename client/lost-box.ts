// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useToast } from "@getpaseo/plugin/client/ui";
import { useContext, useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import type { Held } from "./being-written";
import { BoxFocusContext, typedInto } from "./box-focus";
import type { BoxFocus } from "./box-focus";
import { lostFor, whileUnknown } from "./box-followed";
import type { Opens } from "./box-followed";
import type { DraftStore } from "./draft-store";
import type { Drafting } from "./drafting";
import type { FileInto } from "./focus-into";
import type { Open } from "./groups";
import { takesText } from "./key-events";
import type { PageKeyboardEvent } from "./keyboard";
import { setAsideSaid } from "./review-text";
import type { DraftPlace } from "./starting";
import { ignoreTypedOn } from "./typed-keys";
import { useLatest } from "./web";

// This plugin typechecks without the DOM library. Declare only what this module uses.
interface PageKeyDown extends PageKeyboardEvent {
  stopImmediatePropagation: () => void;
}

interface HeardEvents {
  keydown: PageKeyDown;
  pointerdown: unknown;
}

type Listener = <Type extends keyof HeardEvents>(
  type: Type,
  listener: (event: HeardEvents[Type]) => void,
  capture: true,
) => void;

declare const window: {
  addEventListener: Listener;
  removeEventListener: Listener;
};

type Written = Pick<DraftStore, "written" | "onWrite">;

// Has what's typed go into what's being written while focus is lost from its box, and any other key do
// nothing, until the function it gives is called. Focus that's in another text field by then, or a press
// of the pointer, is the person's own doing, so that it isn't lost any more.
function typingIn(box: BoxFocus, drafts: Written): () => void {
  function hear(event: PageKeyDown): void {
    const caret = box.caret();

    if (caret === undefined || takesText(event.target)) {
      box.leave();

      return;
    }

    event.stopImmediatePropagation();

    if (event.ctrlKey || event.metaKey) {
      return;
    }

    event.preventDefault();

    const typed = typedInto(drafts.written(), caret, event.key);

    if (typed !== undefined) {
      drafts.onWrite(typed.text);
      box.moves(typed.caret);
    }
  }

  window.addEventListener("keydown", hear, true);
  window.addEventListener("pointerdown", box.leave, true);

  return () => {
    window.removeEventListener("keydown", hear, true);
    window.removeEventListener("pointerdown", box.leave, true);
  };
}

// Has what's typed go so, each time focus is lost, from the moment it is, until the function it gives is
// called.
function typingOnLost(box: BoxFocus, drafts: Written): () => void {
  let stop: (() => void) | undefined;

  const forget = box.subscribe(() => {
    if (box.isLost() && Platform.OS === "web") {
      stop ??= typingIn(box, drafts);
    } else {
      stop?.();
      stop = undefined;
    }
  });

  return () => {
    forget();
    stop?.();
  };
}

// Does it after so many milliseconds, if they're given, unless what's returned is called before.
function after(milliseconds: number | undefined, act: () => void): () => void {
  if (milliseconds === undefined) {
    return () => {};
  }

  const timer = setTimeout(act, milliseconds);

  return () => {
    clearTimeout(timer);
  };
}

// Opens the file, if any, after as many milliseconds as it's to be, once each time it's another's.
function useOpened(opens: Opens | undefined, onOpen: (file: FileInto) => void): void {
  const file = opens && JSON.stringify(opens.file);
  const wait = opens?.after;

  const latest = useLatest((asked: string | undefined) => {
    if (opens !== undefined && asked === file) {
      onOpen(opens.file);
    }
  });

  useEffect(
    () =>
      after(wait, () => {
        latest.current(file);
      }),
    [file, wait, latest],
  );
}

// While focus is lost from the box of what's being written, as that went from the page other than by the
// person's own doing, as an agent commits its line: what's typed on goes into it, and the diff that shows
// its line now opens, where the box takes focus back, or once that's given up, does nothing, until whoever
// types it pauses.
export function useFollowedBox(
  { drafts, draft }: Pick<Drafting, "drafts" | "draft">,
  place: Pick<DraftPlace, "fileOf" | "isReading" | "onOpen">,
  open: Open | undefined,
): void {
  const box = useContext(BoxFocusContext);
  const isLost = useSyncExternalStore(box.subscribe, box.isLost);
  const lost = isLost ? lostFor(draft.writing, place, open) : undefined;
  const patience = lost?.patience;

  useEffect(() => typingOnLost(box, drafts), [box, drafts]);
  useOpened(lost?.opens, place.onOpen);
  useEffect(
    () =>
      after(patience, () => {
        ignoreTypedOn();
        box.leave();
      }),
    [box, patience],
  );
}

// Once nothing's been able to show what's being written for a while, by whether its box shows, sets it
// aside, and says so, or leaves it, where it says nothing.
export function useSetAside(
  drafts: DraftStore,
  isNowhere: (isShown: boolean) => boolean,
  onAside: (held: Held) => void,
): void {
  const box = useContext(BoxFocusContext);
  const waits = isNowhere(useSyncExternalStore(box.subscribe, box.isShown));
  const toast = useToast();

  const latest = useLatest(() => {
    const held = drafts.now();

    drafts.end();

    if (held.losing !== "same") {
      onAside(held);
      toast.show(setAsideSaid(held.writing));
    }
  });

  useEffect(
    () =>
      after(waits ? whileUnknown : undefined, () => {
        latest.current();
      }),
    [waits, latest],
  );
}
