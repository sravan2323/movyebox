import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Create a fresh test database and apply migrations. Needs the docker compose Postgres running. */
export default async function setup() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? "postgres://movyebox:movyebox@localhost:5432/movyebox_test");
  const dbName = url.pathname.slice(1);
  const admin = postgres({ host: url.hostname, port: Number(url.port || 5432), user: url.username, password: url.password, database: "postgres", max: 1, onnotice: () => {} });
  await admin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  const sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
  const here = path.dirname(fileURLToPath(import.meta.url));
  await migrate(drizzle(sql), { migrationsFolder: path.resolve(here, "../../../packages/db/migrations") });
  await sql.end();
}
