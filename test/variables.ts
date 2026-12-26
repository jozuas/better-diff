// What each variable that's set is set to by whoever still has it so, the last last, after how it was
// before.
const settings = new Map<string, { value: string | undefined }[]>();

// Runs the action with the environment variable set, which is as it was afterwards. A test that took
// too long goes on while the next ones run, and doesn't take theirs from them as it ends.
export async function withVariable<T>(
  name: string,
  value: string,
  action: () => Promise<T>,
): Promise<T> {
  const all = settings.get(name) ?? [{ value: process.env[name] }];
  const own = { value };

  all.push(own);
  settings.set(name, all);
  process.env = { ...process.env, [name]: value };

  try {
    const result = await action();

    return result;
  } finally {
    all.splice(all.indexOf(own), 1);
    process.env = { ...process.env, [name]: all.at(-1)?.value };

    if (all.length === 1) {
      settings.delete(name);
    }
  }
}
