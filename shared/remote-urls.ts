// A URL with a scheme and a host, as `https://github.com/owner/name.git`, or a host and a path as
// ssh takes them, as `git@github.com:owner/name.git`, with what follows the host.
const remoteUrl = /^(?:[a-z+]+:\/\/[^/]+\/|[^/:]+:(?!\/\/))\/*(?<path>.*?)(?:\.git)?\/*$/iu;

// The repository a remote's URL names on its host, in lower case, as a host takes its name in either
// case: `owner/name`. None for a path on this computer, or a URL without a path.
export function repositoryAt(url: string): string | undefined {
  const { path } = remoteUrl.exec(url)?.groups ?? {};

  return path === "" ? undefined : path?.toLowerCase();
}
