import type { CollectionEntry } from "astro:content";
import { PRODUCT_TITLE, type Doc } from "./docs";

// The upstream sync supplies abbreviated extracts for the visible docs cards.
// Keep complete search summaries here so a new sync cannot truncate them.
const summaries: Record<string, string> = {
  "nyx/installation": "Install Nyx on macOS, Linux or Windows. Compare release binaries and Cargo, verify your download and upgrade an existing installation.",
  "nyx/quickstart": "Read your first Nyx report, filter results by severity and export SARIF for GitHub Code Scanning.",
  "nyx/cli": "Reference for Nyx commands, flags, configuration and exit codes in the terminal and continuous integration.",
  "nyx/serve": "The Nyx browser UI puts source code, finding history and review decisions in one local workspace. See how to read a report and save triage decisions.",
  "nyx/configuration": "Where Nyx looks for configuration files, how project settings override defaults and how to check the effective configuration.",
  "nyx/output": "Compare terminal, JSON and SARIF output from Nyx and choose a report format for local review or CI.",
  "nyx/language-maturity": "Compare Nyx language support, rule coverage and test coverage. See which features are stable and which are still in preview.",
  "nyx/how-it-works": "How Nyx turns source files into a report, from parsing and function summaries to cross-file analysis and the limits of each pass.",
  "nyx/detectors": "An overview of the analysis passes in Nyx, how they differ and how Nyx combines and ranks the findings in a report.",
  "nyx/detectors/cfg": "Nyx documentation on control-flow graphs and how branches and conditions affect the interpretation of a finding.",
  "nyx/detectors/patterns": "What a syntax pattern match means in a Nyx report and how tree-sitter represents the structure of source code.",
  "nyx/detectors/state": "How Nyx represents resource lifecycles and authentication state in reports, including the limits of analysis within a function.",
  "nyx/detectors/taint": "Read a Nyx data flow report and understand the terms source, sink and sanitizer along a recorded path.",
  "nyx/advanced-analysis": "Reference for the additional analysis passes in Nyx, their assumptions and their impact on how to interpret a report.",
  "nyx/auth": "Language and framework coverage for authorization reporting in Nyx, with the assumptions and limitations behind the results.",
  "nyx/dynamic": "What a verification verdict means in a Nyx report, when it is available and how to interpret results from the sandbox.",
  "nyx/rules": "Nyx rule reference with identifiers, capabilities and language coverage for interpreting results in the terminal or browser.",
  "nyx/changelog": "Version history for Nyx, including release dates, changes to the command line, output formats and compatibility notes.",
  "nyx/roadmap": "Current priorities for Nyx and how results from open-source projects and public benchmarks inform future releases.",
  "nyctos/ai-runtime": "The Nyctos AI runtime reference describes the common model interface, adapter choices and how the application represents model output.",
  "nyctos/api": "Nyctos API reference for the local daemon, including versioned HTTP resources and the WebSocket event stream used by the dashboard.",
  "nyctos/architecture": "How the Nyctos local daemon, workspace crates, browser dashboard and Nyx process fit together in a single installation.",
  "nyctos/attack-graph": "How the Nyctos graph represents relationships among records from a single run and where the original records are stored.",
  "nyctos/business-logic-templates": "Reference for the Nyctos business logic template catalog and the metadata associated with each entry.",
  "nyctos/ci/github-actions": "An overview of the Nyctos GitHub Actions integration, its pull request reports and the output available to reviewers.",
  "nyctos/cli": "Nyctos command-line reference for the nyx-agent binary, including subcommands, arguments and exit codes.",
  "nyctos/config": "Reference for the optional nyx-agent.toml configuration file, its sections and the defaults used by Nyctos.",
  "nyctos/dev/frontend": "How Nyctos packages the browser dashboard, embeds its assets and serves the interface through the local daemon.",
  "nyctos/dev/sqlx": "Developer notes on the SQLite schema, migrations and compile-time SQLx query checks used in Nyctos.",
  "nyctos/events": "How the Nyctos dashboard receives live status updates from the local daemon through a WebSocket event stream.",
  "nyctos/install": "Nyctos installation requirements and dependencies, including why the command-line binary still uses the name nyx-agent.",
  "nyctos/product-store": "Where Nyctos keeps local project records and how its command line and browser dashboard share the same SQLite database.",
  "nyctos/quickstart": "A tour of the Nyctos workspace, from its initial state directory to the project view and the findings list.",
  "nyctos/release": "How Nyctos releases are packaged on crates.io and which package supplies the nyx-agent executable.",
  "nyctos/runs": "How Nyctos organizes project runs, associates them with repositories and presents their status and results.",
  "nyctos/state-dir": "A guide to the Nyctos state directory, including the local database, project workspaces, stored artifacts and logs.",
  "nyctos/triggers": "An overview of the scheduling and Git webhook options available in the Nyctos local daemon.",
  "nyctos/triggers/cron": "Reference for the Nyctos scheduler, how it interprets calendar entries and when it evaluates schedules.",
  "nyctos/triggers/webhook": "Reference for the Nyctos Git webhook integration and the branch and event settings for self-hosted repositories.",
};

export function docDescription(doc: Doc) {
  const product = PRODUCT_TITLE[doc.data.product];
  const sentence = doc.data.description.match(/^.{50,175}?[.!?](?=\s|$)/)?.[0];
  return summaries[doc.id] ?? sentence ?? `${doc.data.title} in the ${product} documentation. See the guide and related ${product} reference pages.`;
}

const releases: Record<string, string> = {
  "nyx-alpha": "The first Nyx alpha introduced tree-sitter parsing for ten languages and the initial command-line interface.",
  "nyx-0-2-0": "Nyx 0.2.0 added cross-file analysis and a SQLite index that lets later scans reuse unchanged function summaries.",
  "nyx-0-3-0": "Nyx 0.3.0 introduced per-language configuration for custom rules and SARIF reporting for continuous integration.",
  "nyx-0-4-0": "Nyx 0.4.0 added finding scores, state checks and a threshold for filtering noisy console output.",
  "nyx-0-5-0": "Nyx 0.5.0 introduced a local browser interface for code context, scan history, rules and triage decisions.",
  "nyx-0-6-0": "Nyx 0.6.0 introduced separate reporting for sensitive data in outbound requests and refined how the scanner classifies sources.",
  "nyx-0-7-0": "Nyx 0.7.0 expanded rule coverage across language packs and reduced noise in authorization reports.",
  "nyx-0-8-0": "Nyx 0.8.0 introduced verification verdicts in reports. The release notes compare performance and accuracy with the previous version.",
  "nyx-0-9-0": "Nyx 0.9.0 processes files in parallel and reuses unchanged results. See full scan and incremental timings for Keycloak and Strapi.",
  "nyx-agent": "The original Nyx Agent announcement introduces the local project dashboard and its reports. The project is now called Nyctos.",
};

export function postMetadata(post: CollectionEntry<"blog">) {
  const version = /^nyx-(\d+-\d+-\d+)$/.exec(post.id)?.[1]?.replaceAll("-", ".");
  const title = version && !post.data.title.includes(version) ? `Nyx ${version} | ${post.data.title}` : post.data.title;
  return { version, title, description: releases[post.id] ?? post.data.description };
}
