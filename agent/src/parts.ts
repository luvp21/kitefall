import { constants } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { insideWork, run } from "./sandbox.ts";

/**
 * Runs a command that makes many files, hands them over in order, and clears them away again. The command gets the source as
 * $1 and an empty folder as $2. Files from anywhere are only ever opened inside the sandbox.
 */
export async function withParts<T>(folder: string, command: string, source: string, use: (names: string[], read: (name: string) => Promise<Buffer>) => Promise<T>, signal?: AbortSignal, isPreview = false): Promise<T> {
  const parts = `.kitefall-${crypto.randomUUID()}`;
  try {
    const { code, output } = await run(folder, `mkdir "$2" && ${command}`, { args: [insideWork(folder, source), parts], signal, isPreview });
    if (code !== 0) throw new Error(`That file could not be opened: ${output.slice(-200).replace(/\s+/g, " ")}`);
    const names = (await readdir(join(folder, parts))).sort();
    return await use(names, (name) => readFile(join(folder, parts, name), { flag: constants.O_RDONLY | constants.O_NOFOLLOW }));
  } finally {
    // Removes only the folder made above, by the random name it was given.
    await run(folder, 'rm -rf -- "$1"', { args: [parts] }).catch((cause) => console.error("Temporary files could not be removed:", cause));
  }
}
