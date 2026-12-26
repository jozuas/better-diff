// Runs the action with the environment variable set.
export async function withVariable(
  name: string,
  value: string,
  action: () => Promise<void>,
): Promise<void> {
  const environment = process.env;

  process.env = { ...environment, [name]: value };

  try {
    await action();
  } finally {
    process.env = environment;
  }
}
