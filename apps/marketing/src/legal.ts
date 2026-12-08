/**
 * Who runs the GetNyx services, for the terms of use and the privacy notice.
 *
 * Fields left null are not decided yet. The pages then use neutral wording
 * ("the GetNyx maintainers") and leave the governing-law clause out entirely,
 * rather than showing a placeholder. Fill these in, ideally with a lawyer,
 * and bump `updated`; both pages pick the values up.
 */
export const LEGAL: {
  /** Legal name of the person or company that runs the sites, e.g. "Example Labs LLC". */
  operator: string | null;
  /** Postal address for legal notices. Needed for a DMCA agent registration and by EU/UK privacy law. */
  address: string | null;
  /** Law that governs the terms, e.g. "the Commonwealth of Pennsylvania". */
  governingLaw: string | null;
  /** Courts for disputes, e.g. "the state and federal courts located in Allegheny County, Pennsylvania". */
  courts: string | null;
  /** Date the current versions of both pages took effect (YYYY-MM-DD). */
  updated: string;
} = {
  operator: null,
  address: null,
  governingLaw: null,
  courts: null,
  updated: "2026-12-08",
};

/** How the pages name whoever runs the sites. */
export const operatorName = LEGAL.operator ?? "the maintainers of the GetNyx project";
