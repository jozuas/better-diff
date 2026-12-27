// Stryker disable all: this module imports react-native, which Vitest can't load.
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { readIn } from "./read-in";

// This plugin typechecks without the DOM library. Declare only what this module uses.
type Listener = (type: "keydown" | "pointerdown", listener: () => void, capture: true) => void;

declare const window: { addEventListener: Listener; removeEventListener: Listener };

let keyed = false;

function pressKey(): void {
  keyed = true;
}

function pressPointer(): void {
  keyed = false;
}

// Whether what's pressed now, or was last, on a page that hears presses, was a key, rather than the
// pointer.
export function wasKeyed(): boolean {
  return keyed;
}

// Has the page hear whether what's pressed is a key, or the pointer, while the caller is mounted.
export function useHearsPresses(): void {
  useEffect(() => {
    if (Platform.OS !== "web") {
      return () => {};
    }

    window.addEventListener("keydown", pressKey, true);
    window.addEventListener("pointerdown", pressPointer, true);

    return () => {
      window.removeEventListener("keydown", pressKey, true);
      window.removeEventListener("pointerdown", pressPointer, true);
    };
  }, []);
}

// Whether what's asked now, by what tells it apart from what else is, has shown for long enough to be
// read.
export function useReadable(asked: string | undefined): boolean {
  const [readable, setReadable] = useState<string>();

  useEffect(() => {
    if (asked === undefined) {
      return () => {};
    }

    const wait = setTimeout(() => {
      setReadable(asked);
    }, readIn);

    return () => {
      clearTimeout(wait);
      setReadable(undefined);
    };
  }, [asked]);

  return asked !== undefined && readable === asked;
}

// What says whether what's pressed now answers what's asked, while anything is: the pointer does, and a
// key once that has shown for long enough to be read.
export function useAnswers(asks: boolean): () => boolean {
  const isReadable = useReadable(asks ? "asked" : undefined);

  return () => isReadable || !wasKeyed();
}
