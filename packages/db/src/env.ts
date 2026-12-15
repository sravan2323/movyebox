import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

// Load the monorepo root .env when scripts run from a package folder.
const here = path.dirname(fileURLToPath(import.meta.url));
config({ path: path.resolve(here, "../../../.env"), quiet: true });
