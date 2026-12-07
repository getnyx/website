import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";

/** The methodology document, synced with the data from getnyx/benchmarks. */
const methodology = defineCollection({ loader: glob({ pattern: "METHODOLOGY.md", base: "../../data/benchmarks" }) });
export const collections = { methodology };
