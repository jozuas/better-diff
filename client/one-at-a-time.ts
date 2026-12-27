// What runs tasks one at a time.
export interface OneAtATime {
  run: (task: () => Promise<void>) => Promise<void>;
}

// Runs tasks one at a time: one asked to run while another runs isn't run, rather than waiting its
// turn. Tells the listener each time one starts running, and each time it stops, though it fails.
export function oneAtATime(onRunning: (running: boolean) => void): OneAtATime {
  let running = false;

  return {
    run: async (task) => {
      if (running) {
        return;
      }

      running = true;
      onRunning(true);

      try {
        await task();
      } finally {
        running = false;
        onRunning(false);
      }
    },
  };
}

// Runs tasks one after another, each once those asked to run before it have ended, though one fails.
export function oneAfterAnother(): OneAtATime {
  let last = Promise.resolve();

  return {
    run: async (task) => {
      const before = last;

      async function inTurn(): Promise<void> {
        await before.catch(() => {});
        await task();
      }

      last = inTurn();
      await last;
    },
  };
}
