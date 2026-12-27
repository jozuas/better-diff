// The end of a file's name that shows where the name's cut short, eight characters with their accents, so
// that what kind of file it is does, as "….test.ts" does. With the spaces before it, as text cut short
// shows none at its end.
const nameEnd = /\s*(?:\P{Mark}\p{Mark}*){1,8}$/u;

// The parts of a file's path, for where there's no room for all of it: the folders it's in, which are cut
// short first, with the slash after them, then how its name starts, and how that ends, which isn't cut.
export interface PathParts {
  folders: string;
  start: string;
  end: string;
}

// The name of a repository inside the worktree ends in a slash, as git lists it.
export function pathParts(path: string): PathParts {
  const folders = /.*\/(?=.)/su.exec(path)?.[0] ?? "";
  const name = path.slice(folders.length);
  const start = name.replace(nameEnd, "");

  return { folders, start, end: name.slice(start.length) };
}
