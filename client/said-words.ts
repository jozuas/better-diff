// A part of what's said: a command, or what's before, between or after those, and where it is among them.
interface Said {
  at: number;
  text: string;
  isCommand: boolean;
}

// What's said, in parts, as the commands in it are between backticks, which don't show.
export function saidParts(said: string): Said[] {
  return said.split("`").map((text, at) => ({ at, text, isCommand: at % 2 === 1 }));
}

// The same, where commands can't be set apart, as in a toast.
export function saidPlain(said: string): string {
  return said.replaceAll("`", "");
}
