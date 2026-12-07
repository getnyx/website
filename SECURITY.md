# Security

Report vulnerabilities in this website, the demo or the API privately through
[GitHub Security Advisories](https://github.com/getnyx/website/security/advisories/new),
not in a public issue. If you cannot use GitHub, email contact@nyxsec.dev.

Vulnerabilities in the scanners themselves go to
[getnyx/nyx](https://github.com/getnyx/nyx/security/advisories/new) or
[getnyx/nyctos](https://github.com/getnyx/nyctos/security/advisories/new).

The demo only scans the allowlisted, intentionally vulnerable training
applications in getnyx/benchmarks `demo/allowlist.json`. It does not scan
arbitrary repositories, so it never publishes findings about third-party code
that has not been written to be vulnerable.

The threat model is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#threat-model).
