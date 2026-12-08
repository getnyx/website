# Decision log

Newest last. "Open" means it needs the owner's call.

## Content and claims

1. **Headline claims are computed, not written.** The homepage reads benchmark numbers from `data/benchmarks` at build time. The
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
5. **No enterprise page and no contact form.** There was nothing to sell yet,
   so the page and the form were removed rather than kept as placeholders. The
   `contact_requests` table is dropped by migration 0003.
6. **Benchmark numbers on the sites today are local reference runs** from a
   development container, labelled as such, with timings marked indicative.
   They are replaced by GitHub Actions runs once getnyx/benchmarks is live.

## Architecture

7. **Static sites, separate API.** Marketing and benchmark are prerendered
   Astro (`output: "static"`) served as Workers static assets, so pages are
   indexable, fast and independent of the API. The demo's landing page is
   static too; its worker only adds the per-scan Nyx.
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
13. **The demo is Nyx's own UI.** It serves the UI files `nyx serve` embeds,
    from the same release the scans use, instead of a copy of its screens, so
    the demo shows exactly what a user gets. It is read-only: triage and
    rescans are not available there.
14. **Any public repository.** The allowlist of pinned training apps was
    dropped. The API resolves the repository and commit through GitHub, refuses
    private or oversized ones, and the workflow checks again.
15. **D1 ids and secrets are filled during provisioning**, never committed; the
    deploy workflow refuses to deploy the API with placeholders.
16. **Deploys are manual** (`workflow_dispatch`), production behind a GitHub
    environment with a required reviewer. Nothing deploys on push.
17. **`www.getnyx.io` is a zone redirect** to the apex, not a second copy.
18. **Concurrency cap** of 2 live scans at once (configurable), in addition to
    per-IP and daily caps, so demo scans never crowd out benchmark runs.

## Privacy and security

19. **No analytics.** The only cookie is the demo's `nyx_demo_scan`, which
    names the scan being viewed. Rate limiting keeps a keyed hash of the IP for
    24 hours.
20. **Public scans by default, rate limited.** Anyone can scan a public
    repository; there is no maintainer token on the page. The API keeps
    scanning off until the GitHub token and Turnstile keys are set. Before the
    first public deploy, confirm that this use of GitHub-hosted runners fits
    GitHub's terms.
21. **Every third-party action is pinned to a commit SHA**; scan jobs hold no
    secrets; publication and callbacks run in separate jobs and environments.

## Open

22. **Contact address.** `contact@getnyx.io` (one constant in
    `packages/config`). The mailbox has to exist before launch.
23. **Demo hosting on the free plan.** Nyx runs only in GitHub Actions. There
    it answers, once, every request its UI can make about the scan, and the
    answers are kept as a snapshot in D1; the site serves Nyx's UI and replays
    them. That keeps the demo at $0 with no Containers. SARIF was considered and
    dropped: it has no data flows, evidence, attack surface, explorer or rule
    details, so the UI would show far less than Nyx does. The getnyx/nyx action
    is not used for the same reason: it writes SARIF or JSON, not what the UI
    reads. The cost is that the demo only shows what the snapshot kept (capped
    at 1,500 finding details and 600 files), and the debug views are not
    available.
24. **Site code licence.** GPL-3.0-or-later, matching Nyx.
25. **Privacy notice and terms** are written from what the code does and still
    need review by whoever is responsible for them legally. Who runs the sites,
    their postal address and the governing law are not decided: they live in
    `apps/marketing/src/legal.ts`, and the governing-law clause stays off the
    page until that file sets it. If what the API or demo collects or keeps
    changes, update `/privacy` in the same change.
26. **Semgrep rules.** The benchmark runs Semgrep CE with `semgrep/semgrep-rules`
    at a pinned commit, fetched at run time and not redistributed. Those rules
    are under the Semgrep Rules License v1.0, which should be checked against
    publishing comparative results before the benchmark goes public.
27. **Nyx corpus recall.** The harness measures 0.98 recall on the 1,141-case
    corpus, while Nyx's CHANGELOG says 100%. Worth checking which cases differ
    before the corpus numbers go public.
28. **Upstream Nyx path bug.** Nyx 0.9.0 emitted some `pkg::path`-style file
    paths in Juice Shop. The demo now shows Nyx's own output unchanged, so these
    show as Nyx prints them. A fix belongs in getnyx/nyx.
29. **The `getnyx` org move.** Links assume the repositories live at
    github.com/getnyx/*.
30. **Light theme, system fonts.** The sites follow Nyx's own UI: the same
    off-white background, dark green accent and system font stack, with no
    serif display face. Dark mode follows the system and can be switched from
    the header; Nyx UI screenshots have a dark twin when one is captured
    (`<name>-dark.png` next to the light file).
31. **Nightly next to stable.** The leaderboard shows Nyx built from `master`
    beside the latest release, so changes on `master` are visible before a
    release. Nightly rows carry the commit they were built from.
32. **One header for every site.** The Nyx mark and name, the section links,
    and two icon buttons (GitHub and the theme). No product label or per-site
    subtitle, and Nyctos lives in the docs and footer rather than the top bar.
33. **More scanners, scored on what they read.** Sighthound, SpotBugs with Find
    Security Bugs, Bandit, gosec and njsscan run beside Nyx, OpenGrep and
    Semgrep CE. Single-language tools are scored only on cases in their
    languages, and their rows say how many cases that was.
34. **More datasets.** BenchProctor Go, Rust and Python stand in for the Go and
    Rust SAST benchmarks (BenchProctor grew out of TheAuditorTool's
    sast-benchmark). Python also has OWASP BenchmarkPython 0.1. Juliet C/C++
    comes from a GitHub mirror because NIST's download has no commit to pin.
    Snyk VulnBench uses its 2.0 flows and is recall-only, since it has no safe
    cases.
