import { execFile, spawn } from 'node:child_process';

export type CommandResult = { code: number; stdout: string; stderr: string };

/** Runs without a shell; arguments are never interpolated into a string. */
export type CommandRunner = (
  command: string,
  args: readonly string[],
  options?: {
    env?: Record<string, string | undefined>;
    cwd?: string;
    /** Hands the terminal to the command (for prompts such as gpg's); nothing is captured. */
    interactive?: boolean;
    /** Sent to stdin, so a secret never shows up in the process list. Ignored when interactive. */
    input?: string;
  },
) => Promise<CommandResult>;

// pg_dump output can be large; the default 1 MiB buffer would kill the process.
const MAX_BUFFER = 512 * 1024 * 1024;

// When env is given it replaces process.env; NODE_ENV is re-added because the ProcessEnv typings require it.
const childEnv = (env: Record<string, string | undefined> | undefined) =>
  env && { ...env, NODE_ENV: process.env.NODE_ENV };

const runInteractive: CommandRunner = (command, args, options) =>
  new Promise((resolve) => {
    const child = spawn(command, [...args], {
      env: childEnv(options?.env),
      cwd: options?.cwd,
      stdio: 'inherit',
    });
    child.on('error', (error) => resolve({ code: 1, stdout: '', stderr: error.message }));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout: '', stderr: '' }));
  });

export const runCommand: CommandRunner = (command, args, options) =>
  options?.interactive
    ? runInteractive(command, args, options)
    : runCaptured(command, args, options);

const runCaptured: CommandRunner = (command, args, options) =>
  new Promise((resolve) => {
    const child = execFile(
      command,
      [...args],
      {
        env: childEnv(options?.env),
        cwd: options?.cwd,
        encoding: 'utf8',
        maxBuffer: MAX_BUFFER,
      },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
        resolve({ code, stdout, stderr: error && !stderr ? error.message : stderr });
      },
    );
    if (options?.input === undefined) return;
    // A command that ends without reading its input is reported by its exit code, not by EPIPE.
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(options.input);
  });
