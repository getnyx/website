---
title: "Nyx Agent is live."
description: "Nyx Agent is live."
date: "2026-05-26"
legacy_url: "https://nyxsec.dev/news/nyx-agent"
product: "nyctos"
---

<h2>From scan results to proof</h2>
<p>
Nyx Agent is the live testing layer around <code>nyx</code>. Point it at a repo and a local URL. It starts
or watches the app, maps routes, runs checks, and stores request and response evidence.
</p>
<p>
The target stays local. The API binds to loopback by default. Run history and triage state live in the Nyx
Agent product store.
</p>
<p>Install it from crates.io with Cargo, then run the local doctor check or start the dashboard.</p>

```sh
cargo install nyx-agent
nyx-agent doctor
nyx-agent serve
```


<h2>What it runs</h2>
<p>
A run moves through scan, explore, verify, and triage. Destructive checks are opt-in and meant for
disposable development data.
</p>

<h2>License</h2>
<p>
Nyx Agent is open source under AGPLv3-or-later. Commercial licenses, paid support, onboarding help,
private policy packs, and enterprise terms are available.
</p>

<p class="article-release-notes">
Install with <code>cargo install nyx-agent</code>, explore the product page at
<a href="/nyctos">nyxsec.dev/agent</a>, or view the source at
<a href="https://github.com/nyx-sec/nyx-agent">github.com/nyx-sec/nyx-agent</a>.
</p>
