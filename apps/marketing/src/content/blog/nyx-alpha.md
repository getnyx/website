---
title: "The first scan path."
description: "The first scan path."
date: "2025-06-25"
legacy_url: "https://nyxsec.dev/news/nyx-alpha"
product: "nyx"
---

<h2>0.1.0-alpha</h2>
<p>
Nyx starts with multi-language AST pattern scanning through <code>tree-sitter</code>. Rust, C, C++, Java,
Go, PHP, Python, Ruby, TypeScript, and JavaScript are all in the initial language set. The CLI has the
basics: <code>scan</code>, <code>index</code>, <code>list</code>, and <code>clean</code>.
</p>
<p>
Indexes are SQLite-backed, and configuration lives in generated <code>nyx.conf</code> plus local overrides
in <code>nyx.local</code>. Findings use High, Medium, and Low severity levels.
</p>

<h2>What is included</h2>
<p>
The scan command walks the filesystem, executes language patterns, and prints console output. The index
command can build, rebuild, and report status for a project index. The list and clean commands round out
the first local workflow.
</p>

<p class="article-release-notes">
Release Notes for today's update can be found
<a href="https://github.com/elicpeter/nyx/releases/tag/v0.1.0-alpha">here</a>.
</p>
