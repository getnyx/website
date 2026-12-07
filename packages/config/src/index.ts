/**
 * Facts shared by every GetNyx app. Anything that states a capability, version
 * or licence must match the upstream repositories; update here, not in pages.
 */

export const SITES = {
  marketing: "https://getnyx.io",
  demo: "https://demo.getnyx.io",
  benchmark: "https://benchmark.getnyx.io",
  api: "https://api.getnyx.io",
} as const;

/** Override per environment at build time (preview deployments, local dev). */
export function siteUrl(key: keyof typeof SITES, env?: Record<string, string | undefined>): string {
  const override = env?.[`PUBLIC_${key.toUpperCase()}_URL`];
  return (override || SITES[key]).replace(/\/$/, "");
}

export const GITHUB = {
  org: "https://github.com/getnyx",
  nyx: "https://github.com/getnyx/nyx",
  nyctos: "https://github.com/getnyx/nyctos",
  benchmarks: "https://github.com/getnyx/benchmarks",
  website: "https://github.com/getnyx/website",
} as const;

export const NYX = {
  name: "Nyx",
  version: "0.9.0",
  released: "2026-12-01",
  crate: "nyx-scanner",
  license: "GPL-3.0-or-later",
  install: "cargo install nyx-scanner",
  crates: "https://crates.io/crates/nyx-scanner",
  docsRs: "https://docs.rs/nyx-scanner",
  releases: "https://github.com/getnyx/nyx/releases",
  actionRef: "getnyx/nyx@v0.9.0",
  stableLanguages: ["Python", "JavaScript", "TypeScript", "Go", "Java", "PHP", "Ruby", "Rust"],
  previewLanguages: ["C", "C++"],
  cvesReported: 3,
} as const;

export const NYCTOS = {
  name: "Nyctos",
  formerName: "Nyx Agent",
  version: "0.1.0",
  released: "2026-05-29",
  binary: "nyx-agent",
  crate: "nyx-agent",
  install: "cargo install nyx-agent",
  license: "AGPL-3.0-or-later",
  maturity: "early",
} as const;

export const CONTACT = {
  /** The existing published address. Switch when a getnyx.io mailbox exists. */
  email: "contact@nyxsec.dev",
  /** Private vulnerability reports go through GitHub Security Advisories. */
  nyxAdvisories: "https://github.com/getnyx/nyx/security/advisories/new",
  nyctosAdvisories: "https://github.com/getnyx/nyctos/security/advisories/new",
  websiteAdvisories: "https://github.com/getnyx/website/security/advisories/new",
} as const;

export type NavItem = { label: string; href: string; external?: boolean };

export function primaryNav(env?: Record<string, string | undefined>): NavItem[] {
  return [
    { label: "Nyx", href: `${siteUrl("marketing", env)}/nyx` },
    { label: "Nyctos", href: `${siteUrl("marketing", env)}/nyctos` },
    { label: "Docs", href: `${siteUrl("marketing", env)}/docs` },
    { label: "Benchmarks", href: siteUrl("benchmark", env) },
    { label: "Demo", href: siteUrl("demo", env) },
    { label: "Blog", href: `${siteUrl("marketing", env)}/blog` },
  ];
}
