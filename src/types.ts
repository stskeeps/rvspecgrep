export interface SpecManifestEntry {
  repo: string;
  url: string;
  branch: string;
  adocPath: string;
  description?: string;
}

export interface IndexedFile {
  repo: string;
  path: string;
  content: string;
  lines: string[];
  version: string;
}

export interface SearchMatch {
  repo: string;
  path: string;
  lineNumber: number;
  snippet: string;
  version: string;
}

export interface SearchResponse {
  query: string;
  matches: SearchMatch[];
}

export interface SpecFileInfo {
  repo: string;
  path: string;
  version: string;
}

export interface ApiError {
  error: string;
  code: string;
  details?: unknown;
}
