import type { PageStorage } from "../client/left-writes";

// A browser's storage, as localStorage is, which keeps nothing yet but the text given by key.
export function pageStorage(kept: Readonly<Record<string, string>> = {}): PageStorage {
  const texts = new Map(Object.entries(kept));

  return {
    get length() {
      return texts.size;
    },
    key: (index) => [...texts.keys()][index] ?? null,
    getItem: (key) => texts.get(key) ?? null,
    setItem: (key, value) => {
      texts.set(key, value);
    },
    removeItem: (key) => {
      texts.delete(key);
    },
  };
}
