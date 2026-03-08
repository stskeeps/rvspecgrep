import Fastify from "fastify";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadFromSpecsDir } from "./ingest.js";
import { searchIndex } from "./search.js";
import type { ApiError } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const openApiSchema = {
  openapi: "3.0.0",
  info: {
    title: "RISC-V Specs API",
    description: "Search and retrieve RISC-V specification AsciiDoc files. Designed for agent consumption.",
    version: "0.1.0",
  },
  servers: [{ url: "http://localhost:3000", description: "Local" }],
  paths: {
    "/search": {
      get: {
        summary: "Search specs",
        description: "Full-text search across all indexed RISC-V specification files.",
        operationId: "search",
        parameters: [
          { name: "q", in: "query", required: true, schema: { type: "string" }, description: "Search query" },
          { name: "repo", in: "query", schema: { type: "string" }, description: "Filter by repo" },
          { name: "regex", in: "query", schema: { type: "boolean" }, description: "Use regex pattern" },
          { name: "limit", in: "query", schema: { type: "integer", default: 50 }, description: "Max results" },
        ],
        responses: {
          200: {
            description: "Search results",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    query: { type: "string" },
                    matches: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          repo: { type: "string" },
                          path: { type: "string" },
                          lineNumber: { type: "integer" },
                          snippet: { type: "string" },
                          version: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/file": {
      get: {
        summary: "Get file content",
        description: "Raw AsciiDoc content of a spec file.",
        operationId: "getFile",
        parameters: [
          { name: "path", in: "query", required: true, schema: { type: "string" }, description: "File path (repo/path or path)" },
        ],
        responses: {
          200: {
            description: "File content",
            content: { "text/plain": { schema: { type: "string" } } },
          },
          404: {
            description: "File not found",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    error: { type: "string" },
                    code: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/specs": {
      get: {
        summary: "List indexed specs",
        description: "List all indexed specification files with repo and path.",
        operationId: "listSpecs",
        responses: {
          200: {
            description: "List of spec files",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    specs: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          repo: { type: "string" },
                          path: { type: "string" },
                          version: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/openapi.json": {
      get: {
        summary: "OpenAPI schema",
        description: "OpenAPI 3.0 schema for discovery.",
        operationId: "openapi",
        responses: {
          200: {
            description: "OpenAPI schema",
            content: { "application/json": { schema: { type: "object" } } },
          },
        },
      },
    },
  },
};

async function buildApp() {
  const fastify = Fastify({ logger: true });

  fastify.setErrorHandler((err: unknown, req, reply) => {
    const e = err as { message?: string; code?: string; stack?: unknown; statusCode?: number };
    const apiError: ApiError = {
      error: e?.message ?? "Internal error",
      code: e?.code ?? "INTERNAL_ERROR",
      details: e?.stack,
    };
    reply.status(e?.statusCode ?? 500).send(apiError);
  });

  fastify.get("/openapi.json", async () => openApiSchema);

  fastify.get<{
    Querystring: { q: string; repo?: string; regex?: string; limit?: string };
  }>("/search", async (req, reply) => {
    const { q, repo, regex, limit } = req.query;
    if (!q) {
      const err: ApiError = { error: "Query parameter 'q' is required", code: "BAD_REQUEST" };
      return reply.status(400).send(err);
    }
    const matches = searchIndex.search({
      q,
      repo,
      regex: regex === "true",
      limit: limit ? parseInt(limit, 10) : 50,
    });
    return { query: q, matches };
  });

  fastify.get<{ Querystring: { path: string } }>("/file", async (req, reply) => {
    const { path } = req.query;
    if (!path) {
      const err: ApiError = { error: "Query parameter 'path' is required", code: "BAD_REQUEST" };
      return reply.status(400).send(err);
    }
    const file = searchIndex.getFileByPath(path);
    if (!file) {
      const err: ApiError = { error: "File not found", code: "NOT_FOUND", details: { path } };
      return reply.status(404).send(err);
    }
    return reply.type("text/plain; charset=utf-8").send(file.content);
  });

  fastify.get("/specs", async () => {
    const specs = searchIndex.listSpecs();
    return { specs };
  });

  return fastify;
}

async function main() {
  try {
    const files = loadFromSpecsDir();
    searchIndex.setFiles(files);
    console.log(`Loaded ${files.length} spec files`);
  } catch (err: unknown) {
    console.warn("No specs found. Run 'npm run ingest' first. API will start with empty index.");
    console.warn(err instanceof Error ? err.message : err);
  }

  const app = await buildApp();

  const port = parseInt(process.env["PORT"] ?? "3000", 10);
  const host = process.env["HOST"] ?? "0.0.0.0";
  await app.listen({ port, host });
  console.log(`API ready at http://localhost:${port}`);
  console.log("  GET /search?q=...   - Search specs");
  console.log("  GET /file?path=...  - Get file content");
  console.log("  GET /specs          - List indexed files");
  console.log("  GET /openapi.json   - OpenAPI schema");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
