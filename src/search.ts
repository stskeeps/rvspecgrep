import MiniSearch from "minisearch";
import type { IndexedFile, SearchMatch } from "./types.js";

export interface SearchOptions {
  q: string;
  repo?: string;
  regex?: boolean;
  limit?: number;
}

interface IndexDocument {
  id: string;
  repo: string;
  path: string;
  lineNumber: number;
  content: string;
  version: string;
}

interface HitWithStored {
  repo: string;
  path: string;
  lineNumber: number;
  version: string;
}

const CONTEXT_LINES = 2;

function makeId(repo: string, path: string, lineNumber: number): string {
  return `${repo}:${path}:${lineNumber}`;
}

export class SearchIndex {
  private minisearch: MiniSearch<IndexDocument>;
  private files = new Map<string, IndexedFile>();

  constructor() {
    this.minisearch = new MiniSearch<IndexDocument>({
      fields: ["content"],
      storeFields: ["repo", "path", "lineNumber", "version"],
      searchOptions: {
        boost: { content: 2 },
        prefix: true,
        fuzzy: 0.2,
      },
    });
  }

  addFile(file: IndexedFile): void {
    const key = `${file.repo}:${file.path}`;
    this.files.set(key, file);

    file.lines.forEach((content, i) => {
      const lineNumber = i + 1;
      this.minisearch.add({
        id: makeId(file.repo, file.path, lineNumber),
        repo: file.repo,
        path: file.path,
        lineNumber,
        content,
        version: file.version,
      });
    });
  }

  setFiles(files: IndexedFile[]): void {
    this.minisearch.removeAll();
    this.files.clear();
    for (const f of files) {
      this.addFile(f);
    }
  }

  search(options: SearchOptions): SearchMatch[] {
    const { q, repo, regex, limit = 50 } = options;

    if (!q.trim()) {
      return [];
    }

    if (regex === true) {
      return this.regexSearch(q, repo, limit);
    }

    return this.tokenSearch(q, repo, limit);
  }

  private tokenSearch(q: string, repo?: string, limit = 50): SearchMatch[] {
    let results = this.minisearch.search(q);

    if (repo) {
      results = results.filter((r) => (r as unknown as HitWithStored).repo === repo);
    }

    return results.slice(0, limit).map((r) => this.buildMatch(r as unknown as HitWithStored));
  }

  private regexSearch(q: string, repo?: string, limit = 50): SearchMatch[] {
    const re = new RegExp(q, "gi");
    const matches: SearchMatch[] = [];

    for (const [, file] of this.files) {
      if (repo && file.repo !== repo) continue;

      file.lines.forEach((line, i) => {
        if (matches.length >= limit) return;
        if (re.test(line)) {
          matches.push(
            this.buildMatch({
              repo: file.repo,
              path: file.path,
              lineNumber: i + 1,
              version: file.version,
            })
          );
        }
      });
    }

    return matches;
  }

  private buildMatch(hit: HitWithStored): SearchMatch {
    const file = this.files.get(`${hit.repo}:${hit.path}`);
    if (!file) {
      return {
        ...hit,
        snippet: "",
      };
    }

    const start = Math.max(0, hit.lineNumber - 1 - CONTEXT_LINES);
    const end = Math.min(file.lines.length, hit.lineNumber + CONTEXT_LINES);
    const snippet = file.lines.slice(start, end).join("\n");

    return {
      repo: hit.repo,
      path: hit.path,
      lineNumber: hit.lineNumber,
      snippet,
      version: hit.version,
    };
  }

  getFile(repo: string, path: string): IndexedFile | undefined {
    return this.files.get(`${repo}:${path}`);
  }

  getFileByPath(relativePath: string): IndexedFile | undefined {
    const normalized = relativePath.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\//, "");
    for (const [, file] of this.files) {
      const fullPath = `${file.repo}/${file.path}`;
      if (fullPath === normalized || file.path === normalized) {
        return file;
      }
    }
    return undefined;
  }

  listSpecs(): { repo: string; path: string; version: string }[] {
    const seen = new Set<string>();
    const out: { repo: string; path: string; version: string }[] = [];

    for (const [, file] of this.files) {
      const key = `${file.repo}:${file.path}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ repo: file.repo, path: file.path, version: file.version });
      }
    }

    return out.sort((a, b) => a.repo.localeCompare(b.repo) || a.path.localeCompare(b.path));
  }
}

export const searchIndex = new SearchIndex();
