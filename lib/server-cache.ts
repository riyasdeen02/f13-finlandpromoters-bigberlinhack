import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.join(process.cwd(), ".cache");

export const hashOf = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 32);

export async function cacheRead(folder: string, name: string): Promise<Buffer | null> {
  try {
    return await readFile(path.join(ROOT, folder, name));
  } catch {
    return null;
  }
}

export async function cacheWrite(folder: string, name: string, data: Buffer | string) {
  try {
    await mkdir(path.join(ROOT, folder), { recursive: true });
    await writeFile(path.join(ROOT, folder, name), data);
  } catch {
    // Read-only disk: run without a cache.
  }
}
