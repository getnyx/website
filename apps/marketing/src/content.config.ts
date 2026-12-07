import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/** Docs are synced from the product repositories by scripts/sync-docs.mjs; never edit them here. */
const docs = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/docs" }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().default(""),
    product: z.enum(["nyx", "nyctos"]),
    section: z.string().default(""),
    order: z.number().int(),
    source: z.url(),
  }),
});

const blog = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string().min(1),
    description: z.string().min(1),
    date: z.coerce.date(),
    legacy_url: z.url().optional(),
    product: z.enum(["nyx", "nyctos", "general"]).default("nyx"),
    image: z.string().optional(),
  }),
});

/** The benchmark methodology, synced with the data from getnyx/benchmarks. */
const methodology = defineCollection({
  loader: glob({ pattern: "METHODOLOGY.md", base: "../../data/benchmarks" }),
});

export const collections = { docs, blog, methodology };
