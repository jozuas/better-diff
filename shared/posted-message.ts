// What a message says after the text it starts with, once that's posted: without the whitespace between
// them, unless there's nothing else yet. Undefined where it doesn't start with it.
export function afterPosted(message: string, posted: string): string | undefined {
  if (!message.startsWith(posted)) {
    return undefined;
  }

  const rest = message.slice(posted.length);
  const says = rest.trimStart();

  return posted === "" || says === "" ? rest : says;
}
