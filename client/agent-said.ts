// What's said of an agent: what it's called, the only part that's cut where there's no room for it all,
// and what's before and after that.
export interface AgentSaid {
  before: string;
  title: string;
  after: string;
}

// All of it.
export function saidWhole({ before, title, after }: AgentSaid): string {
  return `${before}${title}${after}`;
}

// A title of more than 24 characters, too long to show whole beside what else there's to say, and as much
// of its start as shows with an ellipsis after it, to the end of a word where a space follows.
const long = /(?=.{25})(?<start>.{0,23})(?<!\s).*/su;

// All that's said of the agent, but for the end of a title that's long.
export function saidShort({ title, ...around }: AgentSaid): string {
  return saidWhole({ title: title.replace(long, "$<start>…"), ...around });
}
