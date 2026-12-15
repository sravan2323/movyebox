import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL ?? "postgres://movyebox:movyebox@localhost:5432/movyebox";

// Reuse one pool across hot reloads in dev.
const g = globalThis as unknown as { __movyeboxSql?: ReturnType<typeof postgres> };
export const sqlClient = g.__movyeboxSql ?? postgres(url, { max: 10 });
if (process.env.NODE_ENV !== "production") g.__movyeboxSql = sqlClient;

export const db = drizzle(sqlClient, { schema });
export type Db = typeof db;
