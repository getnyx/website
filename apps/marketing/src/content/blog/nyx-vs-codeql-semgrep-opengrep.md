---
title: "Nyx nightly vs. CodeQL, Semgrep CE and Opengrep"
description: "Nyx nightly caught 333 of 600 Rust bugs, including 302 that CodeQL, Semgrep CE and Opengrep all missed. We matched reports across six SAST benchmarks."
date: "2026-12-15"
product: "nyx"
image: "/blog/nyx-vs-codeql-semgrep-opengrep.png"
---

Nyx nightly caught 333 of the 600 bugs in [BenchProctor Rust](https://benchmark.getnyx.io/runs/20261214-223507-nightly-benchproctor-rust-160fb9f3). We checked the case IDs against the [CodeQL, Semgrep CE and Opengrep reports](https://benchmark.getnyx.io/runs/20261214-011717-nightly-benchproctor-rust-65ffe41f). Nyx alone caught 302 of those bugs.

All 31 bugs CodeQL caught on Rust also appeared in the Nyx report. Semgrep CE and Opengrep caught the same 26 bugs, and Nyx missed all 26.

Nyx also flagged 175 of the 600 safe Rust cases. The other three tools flagged none.

## F1 scores across six SAST benchmarks

In our December 14 runs, Nyx nightly had the highest F1 of these four scanners on all six suites. F1 gives precision and recall equal weight. On [OWASP Java](https://benchmark.getnyx.io/runs/20261214-012404-nightly-owasp-java-5bd4b5d2), CodeQL caught every bug Nyx found plus 221 more. Nyx’s advantage came from fewer false alarms. It flagged 107 safe cases and CodeQL flagged 531.

<table class="run-comparison">
<caption>F1 score and false positives (FP) by suite</caption>
<thead><tr>
<th scope="col">Suite</th>
<th scope="col">Nyx nightly</th>
<th scope="col">CodeQL</th>
<th scope="col">Semgrep CE</th>
<th scope="col">Opengrep</th>
<th scope="col">F1 gap</th>
</tr></thead>
<tbody>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-223507-nightly-benchproctor-rust-160fb9f3">BenchProctor Rust</a> <small>1,200 cases · <a href="https://benchmark.getnyx.io/runs/20261214-011717-nightly-benchproctor-rust-65ffe41f" aria-label="Other tools on BenchProctor Rust">Other tools</a></small></th>
<td><span aria-hidden="true">Nyx nightly</span> <strong>0.6011</strong> <small>175 FP</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.0983 <small>0 FP</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.0831 <small>0 FP</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.0831 <small>0 FP</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.5028</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-191424-nightly-benchproctor-js-ts-2a2df1dc">BenchProctor JS/TS</a> <small>2,880 cases · <a href="https://benchmark.getnyx.io/runs/20261214-011837-nightly-benchproctor-js-ts-db52a406" aria-label="Other tools on BenchProctor JS/TS">Other tools</a></small></th>
<td><span aria-hidden="true">Nyx nightly</span> <strong>0.4705</strong> <small>179 FP</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.4296 <small>194 FP</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.3020 <small>196 FP</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.3164 <small>204 FP</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.0409</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-191422-nightly-benchproctor-python-afc96bed">BenchProctor Python</a> <small>2,160 cases · <a href="https://benchmark.getnyx.io/runs/20261214-011830-nightly-benchproctor-python-6a5a351b" aria-label="Other tools on BenchProctor Python">Other tools</a></small></th>
<td><span aria-hidden="true">Nyx nightly</span> <strong>0.5918</strong> <small>274 FP</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.3852 <small>123 FP</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.3843 <small>215 FP</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.3870 <small>212 FP</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.2048</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-191411-nightly-benchproctor-go-40ba2310">BenchProctor Go</a> <small>1,200 cases · <a href="https://benchmark.getnyx.io/runs/20261214-011829-nightly-benchproctor-go-0367cfdc" aria-label="Other tools on BenchProctor Go">Other tools</a></small></th>
<td><span aria-hidden="true">Nyx nightly</span> <strong>0.6347</strong> <small>127 FP</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.3193 <small>37 FP</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.4324 <small>38 FP</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.4324 <small>38 FP</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.2023</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-191417-nightly-owasp-python-3bf517f9">OWASP Python</a> <small>1,230 cases · <a href="https://benchmark.getnyx.io/runs/20261214-011814-nightly-owasp-python-83a899de" aria-label="Other tools on OWASP Python">Other tools</a></small></th>
<td><span aria-hidden="true">Nyx nightly</span> <strong>0.8525</strong> <small>77 FP</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.3184 <small>150 FP</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.2804 <small>106 FP</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.2804 <small>106 FP</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.5341</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-191626-nightly-owasp-java-db315bac">OWASP Java</a> <small>2,740 cases · <a href="https://benchmark.getnyx.io/runs/20261214-012404-nightly-owasp-java-5bd4b5d2" aria-label="Other tools on OWASP Java">Other tools</a></small></th>
<td><span aria-hidden="true">Nyx nightly</span> <strong>0.8625</strong> <small>107 FP</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.8281 <small>531 FP</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.7248 <small>552 FP</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.8199 <small>308 FP</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.0344</td>
</tr>
</tbody>
</table>

<small class="run-key">The gap compares Nyx nightly with the highest F1 among the other three tools.</small>

## What a second scanner adds

On [BenchProctor JavaScript and TypeScript](https://benchmark.getnyx.io/runs/20261214-191424-nightly-benchproctor-js-ts-2a2df1dc), Nyx nightly caught 498 bugs and [CodeQL](https://benchmark.getnyx.io/runs/20261214-011837-nightly-benchproctor-js-ts-db52a406) caught 447. Their totals differ by 51, yet adding Nyx to a CodeQL review would turn up 255 more bugs. CodeQL found 204 that Nyx missed.

<figure class="case-split" style="--max:738">
<figcaption>Nyx nightly and CodeQL <span>BenchProctor JS/TS · 1,440 vulnerable cases</span></figcaption>
<div><span>Nyx only</span> <i style="--count:255"></i><b>255</b></div>
<div><span>Both</span> <i style="--count:243"></i><b>243</b></div>
<div><span>CodeQL only</span> <i style="--count:204"></i><b>204</b></div>
<div><span>Neither</span> <i style="--count:738"></i><b>738</b></div>
</figure>

Of the 1,440 safe cases, Nyx flagged 179. CodeQL flagged 88 of those same cases. A team that had already reviewed the CodeQL report would have 91 new false alarms to check alongside those 255 bugs.

In [Nyx’s local report](/docs/nyx/serve#triage), you can leave a note explaining why you dismissed a finding. Commit `.nyx/triage.json` with your code and the next reviewer can read that note in their own checkout.

On [BenchProctor Go](https://benchmark.getnyx.io/runs/20261214-011829-nightly-benchproctor-go-0367cfdc), Semgrep CE and Opengrep agreed on all 1,200 cases. Each caught 176 bugs and flagged 38 safe cases. Adding Nyx nightly to either report brought in another 167 bugs and 115 false alarms.

## How we compared 11,410 cases

The Nyx team maintains the [benchmark harness](https://benchmark.getnyx.io/methodology). We used the December 14, 2026 nightly results for six independent suites where all four tools covered every case and had an F1 score. We excluded our own test sets. Juliet C/C++ had no CodeQL result, and Snyk VulnBench has no safe cases.

We matched reports by case ID and checked that the labels agreed. A scanner got credit once per vulnerable case if it reported the expected issue category in the right file. The line numbers could differ.

We built Nyx from `master` and used the published releases of CodeQL 2.27.6, Semgrep CE 1.189.0 and Opengrep 2.1.0. The F1 table uses Nyx nightly `aba5bd7` for Rust and `4a80deb` for the other five suites. On those five, every Nyx verdict matched the earlier four-tool runs with `3ccb763`.

## Cold scan times

We timed the four tools on the same Ubuntu runner for each of those five suites. Nyx nightly finished first on all five. On Go, Nyx took 2.81 seconds, Opengrep 6.62, Semgrep CE 17.08 and CodeQL 95.62.

<details class="nx-more">
<summary>Scan times for all five suites</summary>
<table class="nx-table nx-table-stack">
<caption>Cold scans on Ubuntu with Nyx nightly <code>3ccb763</code></caption>
<thead><tr>
<th scope="col">Suite</th>
<th scope="col" class="num">Nyx nightly</th>
<th scope="col" class="num">CodeQL</th>
<th scope="col" class="num">Semgrep CE</th>
<th scope="col" class="num">Opengrep</th>
</tr></thead>
<tbody>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-011837-nightly-benchproctor-js-ts-db52a406">BenchProctor JS/TS</a></th>
<td class="num" data-label="Nyx nightly"><strong>8.23s</strong></td>
<td class="num" data-label="CodeQL">232.12s</td>
<td class="num" data-label="Semgrep CE">82.55s</td>
<td class="num" data-label="Opengrep">36.10s</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-011830-nightly-benchproctor-python-6a5a351b">BenchProctor Python</a></th>
<td class="num" data-label="Nyx nightly"><strong>5.42s</strong></td>
<td class="num" data-label="CodeQL">127.70s</td>
<td class="num" data-label="Semgrep CE">90.43s</td>
<td class="num" data-label="Opengrep">41.58s</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-011829-nightly-benchproctor-go-0367cfdc">BenchProctor Go</a></th>
<td class="num" data-label="Nyx nightly"><strong>2.81s</strong></td>
<td class="num" data-label="CodeQL">95.62s</td>
<td class="num" data-label="Semgrep CE">17.08s</td>
<td class="num" data-label="Opengrep">6.62s</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-011814-nightly-owasp-python-83a899de">OWASP Python</a></th>
<td class="num" data-label="Nyx nightly"><strong>5.49s</strong></td>
<td class="num" data-label="CodeQL">70.40s</td>
<td class="num" data-label="Semgrep CE">27.51s</td>
<td class="num" data-label="Opengrep">18.30s</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-012404-nightly-owasp-java-5bd4b5d2">OWASP Java</a></th>
<td class="num" data-label="Nyx nightly"><strong>16.41s</strong></td>
<td class="num" data-label="CodeQL">103.49s</td>
<td class="num" data-label="Semgrep CE">52.19s</td>
<td class="num" data-label="Opengrep">46.06s</td>
</tr>
</tbody>
</table>
<small class="run-key">Times are medians of three scans, except for the single Java scan. CodeQL times include database creation.</small>
</details>

The [Rust rerun](https://benchmark.getnyx.io/runs/20261214-223507-nightly-benchproctor-rust-160fb9f3) took 13.39 seconds on macOS (arm64). We ran the other three tools on Ubuntu, so we can’t compare their times with that result.
