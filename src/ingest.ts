import { readFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { simpleGit } from "simple-git";
import type { SpecManifestEntry, IndexedFile } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const ROOT = join(__dirname, "..");
const SPECS_DIR = join(ROOT, "specs");
const MANIFEST_PATH = join(ROOT, "config", "spec-manifest.json");

function loadManifest(): SpecManifestEntry[] {
  const raw = readFileSync(MANIFEST_PATH, "utf-8");
  return JSON.parse(raw) as SpecManifestEntry[];
}

function findAdocFiles(dir: string, baseDir: string): string[] {
  const out: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true });

  for (const e of entries) {
    const full = join(dir, e.name);
    const rel = relative(baseDir, full);

    if (e.isDirectory()) {
      if (e.name !== ".git" && e.name !== "node_modules") {
        out.push(...findAdocFiles(full, baseDir));
      }
    } else if (e.name.endsWith(".adoc")) {
      out.push(rel);
    }
  }

  return out;
}

async function cloneOrPull(entry: SpecManifestEntry): Promise<string> {
  const targetDir = join(SPECS_DIR, entry.repo);

  if (!existsSync(SPECS_DIR)) {
    mkdirSync(SPECS_DIR, { recursive: true });
  }

  if (existsSync(join(targetDir, ".git"))) {
    const git = simpleGit(targetDir);
    await git.fetch();
    await git.checkout(entry.branch);
    await git.pull();
  } else {
    const git = simpleGit(SPECS_DIR);
    await git.clone(entry.url, entry.repo, ["--branch", entry.branch]);
  }

  return targetDir;
}

function indexRepo(entry: SpecManifestEntry, repoDir: string): IndexedFile[] {
  const adocBase = join(repoDir, entry.adocPath);
  const files: IndexedFile[] = [];

  if (!existsSync(adocBase)) {
    console.warn(`adocPath ${entry.adocPath} not found in ${entry.repo}`);
    return files;
  }

  const adocPaths = findAdocFiles(adocBase, adocBase);

  for (const relPath of adocPaths) {
    const fullPath = join(adocBase, relPath);
    const content = readFileSync(fullPath, "utf-8");
    const lines = content.split(/\r?\n/);

    files.push({
      repo: entry.repo,
      path: join(entry.adocPath, relPath).replace(/\\/g, "/"),
      content,
      lines,
      version: entry.branch,
    });
  }

  return files;
}

export async function runIngest(): Promise<IndexedFile[]> {
  const manifest = loadManifest();
  const allFiles: IndexedFile[] = [];

  for (const entry of manifest) {
    console.log(`Cloning/pulling ${entry.repo}...`);
    const repoDir = await cloneOrPull(entry);
    const files = indexRepo(entry, repoDir);
    allFiles.push(...files);
    console.log(`  Indexed ${files.length} .adoc files`);
  }

  return allFiles;
}

/** Load indexed files from specs/ without cloning. Used by API on startup. */
export function loadFromSpecsDir(): IndexedFile[] {
  const manifest = loadManifest();
  const allFiles: IndexedFile[] = [];

  for (const entry of manifest) {
    const repoDir = join(SPECS_DIR, entry.repo);
    if (!existsSync(repoDir)) continue;

    const files = indexRepo(entry, repoDir);
    allFiles.push(...files);
  }

  return allFiles;
}

async function main(): Promise<void> {
  const allFiles = await runIngest();
  console.log(`\nTotal: ${allFiles.length} files cloned. Run 'npm run dev' to start the API.`);
}

const isIngestCli = process.argv[1]?.includes("ingest");
if (isIngestCli) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
