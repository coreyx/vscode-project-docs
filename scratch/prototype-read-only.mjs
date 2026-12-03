/**
 * Prototype for spec/read-only-mirror TASK-1: what a read-only file allows on this platform, for
 * each file operation the sync engine or Obsidian performs. Not shipped; run by hand:
 *
 *   node scratch/prototype-read-only.mjs <empty scratch folder>
 *
 * Every case starts from a fresh file locked with chmod 0o444, the way the engine would lock a
 * mirrored note, and prints whether the operation succeeded and what was left on disk.
 */
import {
  access,
  chmod,
  constants,
  mkdir,
  open,
  readFile,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import * as path from "node:path";

const root = process.argv[2];
if (!root) {
  console.error("usage: node scratch/prototype-read-only.mjs <empty scratch folder>");
  process.exit(2);
}
await mkdir(root, { recursive: true });

let counter = 0;

/** Creates a fresh, locked file and returns its path. */
async function lockedFile() {
  const file = path.join(root, `note-${++counter}.md`);
  await writeFile(file, "repo text\n");
  await chmod(file, 0o444);
  return file;
}

/** Whether the current process may write to `file`. */
async function writable(file) {
  try {
    await access(file, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Runs one case and prints a single line describing the outcome. */
async function run(name, operation) {
  try {
    const left = await operation();
    console.log(`ok     ${name}${left ? `: ${left}` : ""}`);
  } catch (error) {
    console.log(`FAILED ${name}: ${error.code ?? error.message}`);
  }
}

console.log(`platform ${process.platform}, node ${process.version}`);

await run("chmod 0o444 makes the file read-only", async () => {
  const file = await lockedFile();
  const mode = ((await stat(file)).mode & 0o777).toString(8);
  return `mode ${mode}, writable ${await writable(file)}`;
});

await run("direct write (what an editor's save does)", async () => {
  const file = await lockedFile();
  await writeFile(file, "vault edit\n");
  return `content now ${JSON.stringify(await readFile(file, "utf8"))}`;
});

await run("atomic write: temp file renamed over it (the engine's writeAtomic)", async () => {
  const file = await lockedFile();
  const temp = `${file}.tmp`;
  const handle = await open(temp, "wx");
  await handle.writeFile("new repo text\n");
  await handle.close();
  try {
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
  return `content ${JSON.stringify(await readFile(file, "utf8"))}, writable ${await writable(file)}`;
});

await run("rename in place", async () => {
  const file = await lockedFile();
  const to = file.replace(/\.md$/, " renamed.md");
  await rename(file, to);
  return `renamed, still writable ${await writable(to)}`;
});

await run("move into the vault's .trash folder (the engine's vault trash)", async () => {
  const file = await lockedFile();
  const trash = path.join(root, ".trash");
  await mkdir(trash, { recursive: true });
  await rename(file, path.join(trash, path.basename(file)));
  return "moved";
});

await run("delete (unlink)", async () => {
  const file = await lockedFile();
  await unlink(file);
  return "deleted";
});

await run("unlock with chmod 0o644, then write", async () => {
  const file = await lockedFile();
  await chmod(file, 0o644);
  await writeFile(file, "after unlock\n");
  return `writable ${await writable(file)}`;
});

await rm(root, { recursive: true, force: true }).catch(() => undefined);
