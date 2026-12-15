import "./env";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { fileURLToPath } from "node:url";
import path from "node:path";

const url = process.env.DATABASE_URL ?? "postgres://movyebox:movyebox@localhost:5432/movyebox";
const sql = postgres(url, { max: 1 });
const here = path.dirname(fileURLToPath(import.meta.url));

await migrate(drizzle(sql), { migrationsFolder: path.join(here, "..", "migrations") });
console.log("Migrations applied");
await sql.end();
