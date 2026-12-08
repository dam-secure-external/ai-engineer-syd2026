/**
 * Minimal terminal spinner for workshop scripts.
 * Animates in-place with elapsed time on a TTY; prints plain lines when piped.
 */

// ── Types ───────────────────────────────────────────────────────────────────

export interface Spinner {
  /** Updates the label shown next to the spinner. */
  update(label: string): void;
  /** Prints a permanent line cleanly above the active spinner. */
  log(line: string): void;
  /** Stops the spinner and clears its line. */
  stop(): void;
}

// ── Constants ───────────────────────────────────────────────────────────────

const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const COLOR = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;

export const style = {
  bold: (text: string) => (COLOR ? `\x1b[1m${text}\x1b[0m` : text),
  dim: (text: string) => (COLOR ? `\x1b[2m${text}\x1b[0m` : text),
  cyan: (text: string) => (COLOR ? `\x1b[36m${text}\x1b[0m` : text),
  green: (text: string) => (COLOR ? `\x1b[32m${text}\x1b[0m` : text),
  yellow: (text: string) => (COLOR ? `\x1b[33m${text}\x1b[0m` : text),
  red: (text: string) => (COLOR ? `\x1b[31m${text}\x1b[0m` : text),
};

// ── Implementation ──────────────────────────────────────────────────────────

export function startSpinner(initialLabel: string | (() => string)): Spinner {
  const startedAt = Date.now();
  let getLabel = typeof initialLabel === 'function' ? initialLabel : () => initialLabel;

  if (!process.stdout.isTTY) {
    console.log(`… ${getLabel()}`);
    return {
      update(label: string) {
        getLabel = () => label;
      },
      log(line: string) {
        console.log(line);
      },
      stop() {},
    };
  }

  let frame = 0;
  let stopped = false;

  const render = () => {
    if (stopped) return;
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    process.stdout.write(`\r\x1b[2K${style.cyan(FRAMES[frame++ % FRAMES.length])} ${getLabel()} ${style.dim(`(${elapsed}s)`)}`);
  };

  render();
  const timer = setInterval(render, 100);

  return {
    update(label: string) {
      getLabel = () => label;
      render();
    },
    log(line: string) {
      if (!stopped) process.stdout.write('\r\x1b[2K');
      console.log(line);
      render();
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      process.stdout.write('\r\x1b[2K');
    },
  };
}
