---
title: "Nyx vs. CodeQL, Semgrep CE and Opengrep"
description: "Nyx 0.9.0 caught 11 more JS/TS bugs than CodeQL. They disagreed on 429. We compared both tools with Semgrep CE and Opengrep across six SAST benchmarks."
date: "2026-12-15"
product: "nyx"
image: "/blog/nyx-vs-codeql-semgrep-opengrep.png"
---

BenchProctor labels 1,440 of its JavaScript and TypeScript cases as vulnerable. Nyx 0.9.0 caught 458 and CodeQL 2.27.6 caught 447. Their totals differ by 11, yet they disagreed on 429 of those cases.

We matched the [reports by case ID](https://benchmark.getnyx.io/runs/20261214-181130-stable-benchproctor-js-ts-3e3c3e3b) and counted 667 distinct cases where at least one scanner got it right. Only 238 appeared in both reports.

<figure class="case-split" style="--max:773">
<figcaption>JavaScript and TypeScript <span>BenchProctor · 1,440 positive cases</span></figcaption>
<div><span>Nyx only</span> <i style="--count:220"></i><b>220</b></div>
<div><span>Both</span> <i style="--count:238"></i><b>238</b></div>
<div><span>CodeQL only</span> <i style="--count:209"></i><b>209</b></div>
<div><span>Neither</span> <i style="--count:773"></i><b>773</b></div>
</figure>

The other 1,440 cases are safe. Nyx flagged 226 of them and CodeQL flagged 194. If you’d already reviewed the CodeQL report, 111 false alarms in the Nyx report would look familiar. You’d have 115 new ones to review, and 83 you’d seen before would be gone.

Once someone on your team has reviewed a false alarm in [Nyx](/download), they can leave a note in the [local browser view](/docs/nyx/serve#triage) explaining why they dismissed it. If they commit `.nyx/triage.json` with the code, you’ll see that note in your checkout.

## Results across all six suites

Semgrep Community Edition and Opengrep tied at 0.4324 F1 on [BenchProctor Go](https://benchmark.getnyx.io/runs/20261214-011759-stable-benchproctor-go-683f5f2b). They gave the same verdict on all 1,200 cases. Opengrep finished in 8.88 seconds and Semgrep CE took 24.40.

Compared with either tool, Nyx caught 37 more bugs at the cost of 57 more false alarms. The extra recall was enough to lift Nyx above both on F1, which gives precision and recall equal weight.

<table class="run-comparison">
<caption>F1 score and cold scan time by suite</caption>
<thead><tr>
<th scope="col">Suite</th>
<th scope="col">Nyx</th>
<th scope="col">CodeQL</th>
<th scope="col">Semgrep CE</th>
<th scope="col">Opengrep</th>
<th scope="col">Nyx F1 gap</th>
</tr></thead>
<tbody>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-181130-stable-benchproctor-js-ts-3e3c3e3b">BenchProctor JS/TS</a> <small>2,880 cases</small></th>
<td><span aria-hidden="true">Nyx</span> <strong>0.4313</strong> <small><strong>11.55s</strong></small></td>
<td><span aria-hidden="true">CodeQL</span> 0.4296 <small>328.18s</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.3020 <small>113.01s</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.3164 <small>56.15s</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.0017</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-181138-stable-benchproctor-python-16ab82df">BenchProctor Python</a> <small>2,160 cases</small></th>
<td><span aria-hidden="true">Nyx</span> <strong>0.4930</strong> <small><strong>7.47s</strong></small></td>
<td><span aria-hidden="true">CodeQL</span> 0.3852 <small>200.76s</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.3843 <small>137.03s</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.3870 <small>82.71s</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.1060</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-011759-stable-benchproctor-go-683f5f2b">BenchProctor Go</a> <small>1,200 cases</small></th>
<td><span aria-hidden="true">Nyx</span> <strong>0.4692</strong> <small><strong>4.08s</strong></small></td>
<td><span aria-hidden="true">CodeQL</span> 0.3193 <small>131.42s</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.4324 <small>24.40s</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.4324 <small>8.88s</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.0368</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-011714-stable-benchproctor-rust-3362d2cd">BenchProctor Rust</a> <small>1,200 cases</small></th>
<td><span aria-hidden="true">Nyx</span> <strong>0.2385</strong> <small>3.40s</small></td>
<td><span aria-hidden="true">CodeQL</span> 0.0983 <small>1905.67s</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.0831 <small>7.81s</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.0831 <small><strong>1.84s</strong></small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.1402</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-181113-stable-owasp-python-46e3f0fa">OWASP Python</a> <small>1,230 cases</small></th>
<td><span aria-hidden="true">Nyx</span> <strong>0.3815</strong> <small><strong>4.47s</strong></small></td>
<td><span aria-hidden="true">CodeQL</span> 0.3184 <small>72.01s</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.2804 <small>29.56s</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.2804 <small>19.46s</small></td>
<td class="gain"><span aria-hidden="true">F1 gap</span> +0.0631</td>
</tr>
<tr>
<th scope="row"><a href="https://benchmark.getnyx.io/runs/20261214-184213-stable-owasp-java-033214bf">OWASP Java</a> <small>2,740 cases</small></th>
<td><span aria-hidden="true">Nyx</span> 0.6723 <small><strong>16.75s</strong></small></td>
<td><span aria-hidden="true">CodeQL</span> <strong>0.8281</strong> <small>101.50s</small></td>
<td><span aria-hidden="true">Semgrep CE</span> 0.7248 <small>50.60s</small></td>
<td><span aria-hidden="true">Opengrep</span> 0.8199 <small>44.35s</small></td>
<td class="loss"><span aria-hidden="true">F1 gap</span> −0.1558</td>
</tr>
</tbody>
</table>

<small class="run-key">The gap compares Nyx with the highest F1 among the other three tools. Times are medians of three runs, except for the single Java run.</small>

Nyx 0.9.0 had the highest F1 of these four scanners on five suites. The exception was [OWASP Java](https://benchmark.getnyx.io/runs/20261214-184213-stable-owasp-java-033214bf), where CodeQL caught all 838 bugs Nyx found and another 537. If you already had the CodeQL report, Nyx added 220 correct matches on JavaScript and TypeScript and none on Java.

Our widest lead was on [BenchProctor Rust](https://benchmark.getnyx.io/runs/20261214-011714-stable-benchproctor-rust-3362d2cd). Even there, Nyx 0.9.0 caught only 91 of 600 bugs and flagged 72 of the 600 safe cases.

## How we scored 11,410 cases

The Nyx team maintains the [benchmark harness](https://benchmark.getnyx.io/methodology). We used the last complete stable run on December 14, 2026, for each independent suite with full coverage and an F1 score for all four scanners. We excluded our own test sets. Juliet C/C++ had no CodeQL run, and Snyk VulnBench has no safe cases.

A scanner got credit once per vulnerable case if it reported the expected issue category in the right file. Two scanners could agree on a case even if their reports pointed to different lines.

For each suite we ran Nyx 0.9.0, CodeQL 2.27.6, Semgrep CE 1.189.0 and Opengrep 2.1.0 one at a time on the same machine. Times include CodeQL database creation and exclude installation and dataset preparation.

[Nyx 0.9.0 and the 51-second walkthrough](/blog/nyx-0-9-0#walkthrough)
