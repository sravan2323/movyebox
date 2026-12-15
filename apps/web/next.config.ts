import type { NextConfig } from "next";
import { config } from "dotenv";
import path from "node:path";

// Load the monorepo root .env so every app shares one config file.
config({ path: path.resolve(process.cwd(), "../../.env"), quiet: true });

const nextConfig: NextConfig = {
  transpilePackages: ["@movyebox/db", "@movyebox/ai"],
  // Native / heavy packages stay out of the bundle and load from node_modules at runtime.
  serverExternalPackages: ["@huggingface/transformers", "onnxruntime-node", "sharp"],
  images: { unoptimized: true },
};

export default nextConfig;
