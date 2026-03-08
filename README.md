# RISC-V Specs API

API for searching RISC-V specification AsciiDoc files. Designed for agent consumption with structured JSON, OpenAPI schema, and citation-ready responses.

**Scope:** RVA23U-focused — Unprivileged + Privileged ISA, RVA23 profile, and ELF psABI for application binaries.

## Setup

```bash
npm install
```

## Ingest specs

Clone RISC-V spec repos and index `.adoc` files:

```bash
npm run ingest
```

This clones the repos listed in `config/spec-manifest.json` into `specs/`. Add or edit manifest entries to include additional spec sources.

## Start the API

```bash
npm run dev
```

The API runs at `http://localhost:3000`.

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/search?q={term}` | Full-text search across specs. Returns matches with citation metadata. |
| GET | `/file?path={path}` | Raw AsciiDoc content of a spec file. |
| GET | `/specs` | List indexed files with repo/section metadata. |
| GET | `/openapi.json` | OpenAPI 3.0 schema for discovery. |

### Search parameters

- `q` (required): Search query
- `repo`: Filter by repo (e.g. `riscv-isa-manual`)
- `regex`: Use regex pattern (`true` for exact grep-style)
- `limit`: Max results (default 50)

## Example: curl

```bash
# Search for mtvec
curl "http://localhost:3000/search?q=mtvec"

# Search with regex
curl "http://localhost:3000/search?q=CSR%5C+m%5Cw%2B&regex=true"

# Get file content
curl "http://localhost:3000/file?path=riscv-isa-manual/src/machine.adoc"

# List all indexed specs
curl "http://localhost:3000/specs"

# OpenAPI schema
curl "http://localhost:3000/openapi.json"
```

## Example: agent / MCP

Agents can use the OpenAPI schema at `GET /openapi.json` to discover endpoints and parameters. Search responses include `repo`, `path`, `lineNumber`, and `snippet` for citation.

```json
{
  "query": "mtvec",
  "matches": [
    {
      "repo": "riscv-isa-manual",
      "path": "src/machine.adoc",
      "lineNumber": 142,
      "snippet": "...context...",
      "version": "main"
    }
  ]
}
```

Errors are returned as `{ "error": "...", "code": "...", "details": ... }`.
