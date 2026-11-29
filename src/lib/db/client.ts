import dotenv from "dotenv";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import * as authSchema from "@/lib/auth/schema";
import * as directorySchema from "@/lib/directory/schema";

type DbInstance = NodePgDatabase<typeof authSchema & typeof directorySchema>;

function createMockDb(): DbInstance {
  console.warn("[AI Studio] Database not connected — using mock");
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: { data?: Record<string, unknown> }) => d?.data ?? {},
    update: async (d?: { data?: Record<string, unknown> }) => d?.data ?? {},
    delete: async () => ({}),
  };
  const chainable = (): unknown =>
    new Proxy(() => {}, {
      get: (_target, prop) => {
        if (prop === "then") {
          return (
            onFulfilled?: (value: unknown[]) => unknown,
            onRejected?: (reason: unknown) => unknown,
          ) => Promise.resolve([]).then(onFulfilled, onRejected);
        }
        if (prop === "catch") {
          return (onRejected?: (reason: unknown) => unknown) =>
            Promise.resolve([]).catch(onRejected);
        }
        if (prop === "finally") {
          return (onFinally?: () => void) =>
            Promise.resolve([]).finally(onFinally);
        }
        if (prop === "execute") {
          return async () => [];
        }
        return () => chainable();
      },
      apply: () => chainable(),
    });

  return new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (prop === "_") {
          const combinedSchema = { ...authSchema, ...directorySchema };
          return { fullSchema: combinedSchema, schema: combinedSchema };
        }
        if (prop === "query") {
          return new Proxy({}, { get: () => noOp });
        }
        if (
          prop === "select" ||
          prop === "insert" ||
          prop === "update" ||
          prop === "delete"
        ) {
          return () => chainable();
        }
        return async () => [];
      },
    },
  ) as unknown as DbInstance;
}

function isValidPostgresUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname || parsed.searchParams.get("host") || "";
    return (
      (parsed.protocol === "postgres:" || parsed.protocol === "postgresql:") &&
      Boolean(host) &&
      host !== "base" &&
      host !== "host"
    );
  } catch {
    return false;
  }
}

if (!isValidPostgresUrl(process.env.DATABASE_URL)) {
  try {
    dotenv.config({ override: true, quiet: true });
  } catch {
    // Ignore missing .env in production/serverless environments
  }
}

let pool: Pool | null = null;
let db: DbInstance;

try {
  const databaseUrl = process.env.DATABASE_URL;
  if (!isValidPostgresUrl(databaseUrl)) {
    db = createMockDb();
  } else {
    pool = new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 3000,
    });
    pool.on("error", (err) => {
      console.warn("[AI Studio] Database pool warning:", err.message);
    });
    attachDatabasePool(pool);
    db = drizzle(pool, { schema: { ...authSchema, ...directorySchema } });
  }
} catch {
  pool = null;
  db = createMockDb();
}

export { db };

// Database connection check function
export async function checkDbConnection(): Promise<string> {
  if (!process.env.DATABASE_URL || !pool) {
    return "No DATABASE_URL environment variable";
  }
  try {
    await pool.query("SELECT version()");
    return "Database connected";
  } catch (error) {
    console.warn(
      "[AI Studio] Database not connected:",
      error instanceof Error ? error.message : String(error),
    );
    return "Database not connected";
  }
}