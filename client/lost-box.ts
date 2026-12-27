// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useToast } from "@getpaseo/plugin/client/ui";
import { useContext, useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import type { Held } from "./being-written";
import { BoxFocusContext, typedInto } from "./box-focus";
import type { BoxFocus, Gone } from "./box-focus";
import { lostFor, whileUnknown } from "./box-followed";
import type { Opens } from "./box-followed";
import type { PlaceNow } from "./draft-place";
import type { DraftStore } from "./draft-store";
import { KeyboardFocusContext } from "./focus";
import type { KeyboardFocus } from "./focus";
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
// of the pointer, or of a key while it's lost from anything else, is the person's own doing, so that it
// isn't lost any more.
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

// Has what's typed go so, each time focus is lost and nowhere else, from the moment it is, until the
// function it gives is called.
function typingOnLost(box: BoxFocus, drafts: Written): () => void {
  let stop: (() => void) | undefined;

  const forget = box.subscribe(() => {
    const lost = box.lost();

    if (lost?.isAway === false && Platform.OS === "web") {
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

// Does it, as the latest render has it, once it's been given milliseconds to do it after for that long.
export function useAfter(milliseconds: number | undefined, act: () => void): void {
  const latest = useLatest(act);

  useEffect(
    () =>
      after(milliseconds, () => {
        latest.current();
      }),
    [milliseconds, latest],
  );
}

// Opens the file, if any, after as many milliseconds as it's to be, once each time it's another's.
function useOpened(opens: Opens | undefined, onOpen: DraftPlace["onOpen"]): void {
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

// What shows the file, for the box that's lost to show in it: with focus in it, but where that has moved on
// from the panel. What's being written takes that itself.
function opener(
  { key, isAway }: Gone,
  focus: Pick<KeyboardFocus, "toComment" | "showComment">,
  onOpen: DraftPlace["onOpen"],
): DraftPlace["onOpen"] {
  return (file) => {
    function open(): void {
      onOpen(file);
    }

    if (key === "draft") {
      open();
    } else if (isAway) {
      focus.showComment(key, file);
      open();
    } else {
      focus.toComment(key, file, open);
    }
  };
}

// While focus is lost from a box under a line, as that went from the page other than by the person's own
// doing, as an agent commits its line: what's typed on goes into what's being written, and the diff that
// shows its line now opens, where the box takes focus back, or once that's given up, does nothing, until
// whoever types it pauses.
export function useFollowedBox(
  drafts: Written,
  place: Pick<PlaceNow, "placedOf" | "fileOf" | "isReading" | "lists" | "onOpen">,
  open: Open | undefined,
): void {
  const box = useContext(BoxFocusContext);
  const focus = useContext(KeyboardFocusContext);
  const gone = useSyncExternalStore(box.subscribe, box.lost);
  const lost = gone && lostFor(gone.key, place.placedOf(gone.key), place, open);
  const patience = lost?.patience;

  useEffect(() => typingOnLost(box, drafts), [box, drafts]);
  useEffect(() => {
    if (gone?.isAway === false && gone.key !== "draft") {
      focus.stayOnComment(gone.key);
    }
  }, [focus, gone]);
  useOpened(lost?.opens, gone === undefined ? place.onOpen : opener(gone, focus, place.onOpen));
  useEffect(
    () =>
      after(patience, () => {
        if (box.caret() !== undefined) {
          ignoreTypedOn({ typing: true });
        }

        box.leave();
      }),
    [box, patience],
  );
}

interface HeldBox {
  // Whether focus is in a box under a line, or lost from it, so that what the view shows stays.
  held: boolean;
  // The same as `act`, as the person's own doing, which has the view show something else.
  leaving: <Given>(act: (given: Given) => void) => (given: Given) => void;
}

export function useHeldBox(): HeldBox {
  const box = useContext(BoxFocusContext);

  return {
    held: useSyncExternalStore(box.subscribe, box.isHeld),
    leaving: (act) => (given) => {
      box.opens();
      act(given);
    },
  };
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

  useAfter(waits ? whileUnknown : undefined, () => {
    const held = drafts.now();

    drafts.end();

    if (held.losing !== "same") {
      onAside(held);
      toast.show(setAsideSaid(held.writing));
    }
  });
}
