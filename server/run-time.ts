// A process, as far as this needs it.
export interface Process {
  exitCode: number | null;
  signalCode: string | null;
  once: (event: "close", listener: () => void) => this;
}

// How often to look whether a process is still running, in milliseconds.
const between = 10;

// Tells `ran` how many milliseconds the process ran, once it has exited and its output has ended:
// until it was last seen running, as a busy event loop hears late that it has exited. That's never
// longer than it ran, and only shorter by the time between two looks, and by what the event loop
// was busy for as it exited.
export function timeRun(child: Process, ran: (milliseconds: number) => void): void {
  const started = performance.now();
  let running = 0;

  const looking = setInterval(() => {
    const now = performance.now();

    // The event loop hears of exits between its timers and its immediates, so a process that had
    // exited by now is known to have by then.
    setImmediate(() => {
      if (child.exitCode === null && child.signalCode === null) {
        running = now - started;
      }
    });
  }, between);

  child.once("close", () => {
    clearInterval(looking);
    ran(running);
  });
}
