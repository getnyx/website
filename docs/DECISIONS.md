# Decision log

Newest last. "Open" means it needs the owner's call.

## Content and claims

1. **Headline claims are computed, not written.** The homepage and comparison
   pages read benchmark numbers from `data/benchmarks` at build time. The
   suggested headline "Find more vulnerabilities. Report fewer false positives."
   is not used, because on the current local reference runs Nyx has lower F1 than
   OpenGrep and Semgrep CE on OWASP BenchmarkJava (0.672 against 0.746 and
   0.725), while it leads on BenchProctor JS/TS (F1 0.431 against 0.302 for
   both). The copy states both.
2. **First-party datasets never drive headlines.** The Nyx corpus is shown and
   labelled first-party; it is excluded from summary claims.
3. **No CodeQL page.** There is no substantiated comparison yet (spec: only when
   one exists).
4. **Nyctos is presented as early-stage.** It is version 0.1.0; its page says so.
   "Nyx Agent" became Nyctos in copy, but install commands keep the published
   crate name `nyx-agent` so they still work.
5. **Enterprise is early access only.** No prices, SLAs or features that do not
   exist. The form collects interest.
6. **Benchmark numbers on the sites today are local reference runs** from a
   development container, labelled as such, with timings marked indicative.
   They are replaced by GitHub Actions runs once getnyx/benchmarks is live.

## Architecture

7. **Static sites, separate API.** Marketing, benchmark and demo are prerendered
   Astro (`output: "static"`) served as Workers static assets, so pages are
   indexable, fast and independent of the API. SSR was not needed for any page.
8. **Benchmark data ships with the site** under `/data` on benchmark.getnyx.io,
   refreshed through a reviewed pull request (`sync-benchmarks.yml`). The API's
   `/api/benchmarks` serves the same bundles from R2 for other consumers.
9. **One provider interface for scans.** GitHub Actions is the only real
   provider; a `fixture` provider exists for local development and is refused in
   any other environment.
10. **Success only from the signed callback.** GitHub's run status can fail or
    time out a job but never mark it succeeded.
11. **Dispatch asks GitHub for the run id** (`return_run_details`) and follows
    that run directly; the run-name lookup remains as a fallback.
12. **SSE replays recorded events only.** No percentages, no estimated progress.
13. **Triage is session-only** (`sessionStorage`), never sent to a server.
14. **SARIF:** preloaded results offer Nyx's own SARIF file; live results offer a
    SARIF converted from the demo result, labelled "converted".
15. **D1 ids and secrets are filled during provisioning**, never committed; the
    deploy workflow refuses to deploy the API with placeholders.
16. **Deploys are manual** (`workflow_dispatch`), production behind a GitHub
    environment with a required reviewer. Nothing deploys on push.
17. **`www.getnyx.io` is a zone redirect** to the apex, not a second copy.
18. **Concurrency cap** of 2 live scans at once (configurable), in addition to
    per-IP and daily caps, so demo scans never crowd out benchmark runs.

## Privacy and security

19. **No analytics and no cookies.** Rate limiting keeps a keyed hash of the IP
    for 24 hours; contact requests are kept 12 months.
20. **Live scans ship disabled** in preview and production. Turning on public
    scans waits for the owner and, per the spec, confirmation that this use of
    GitHub-hosted runners fits GitHub's terms.
21. **Every third-party action is pinned to a commit SHA**; scan jobs hold no
    secrets; publication and callbacks run in separate jobs and environments.

## Open

22. **Contact address.** Copy uses the existing `contact@nyxsec.dev`. Switch
    when a getnyx.io mailbox exists (one constant in `packages/config`).
23. **Contact notifications.** Requests are stored in D1 only. Options: Cloudflare
    Email Routing `send_email` binding to forward each one, or check D1 by hand.
24. **Site code licence.** None chosen; MIT is the usual choice for a website.
25. **Privacy notice and terms** are drafts written from what the code does.
    They need review by whoever is responsible for them legally.
26. **Semgrep rules.** The benchmark runs Semgrep CE with `semgrep/semgrep-rules`
    at a pinned commit, fetched at run time and not redistributed. Those rules
    are under the Semgrep Rules License v1.0, which should be checked against
    publishing comparative results before the benchmark goes public.
27. **Nyx corpus recall.** The harness measures 0.98 recall on the 1,141-case
    corpus, while Nyx's CHANGELOG says 100%. Worth checking which cases differ
    before the corpus numbers go public.
28. **Upstream Nyx path bug.** Nyx 0.9.0 emitted some `pkg::path`-style file
    paths in Juice Shop; the demo normalizer repairs them (4 paths) and says so
    on the page. A fix belongs in getnyx/nyx.
29. **The `getnyx` org move.** Links assume the repositories live at
    github.com/getnyx/*.
