// Keeps the event loop busy for so many milliseconds, as the plugin's own work does.
export function keepBusy(milliseconds: number): void {
  const until = performance.now() + milliseconds;

  while (performance.now() < until) {
    // Nothing else runs meanwhile.
  }
}
