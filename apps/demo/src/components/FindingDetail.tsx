import type { DemoFinding, DemoResult } from "@getnyx/schemas";
import { CodeViewer, ConfidenceBadge, SeverityBadge } from "@getnyx/ui/react";
import { baseRule, ruleFamily, sourceKindLabel, verdictLabel } from "../lib/rules";
import { sourceUrl, TRIAGE_LABEL, type TriageStatus } from "../lib/findings";

type Props = {
  result: DemoResult;
  finding: DemoFinding;
  docsBase: string;
  triage: { status: TriageStatus; note: string };
  onTriage: (t: { status: TriageStatus; note: string }) => void;
};

const STEP_LABEL: Record<string, string> = { source: "Source", assignment: "Assignment", call: "Call", phi: "Merge", sink: "Sink" };

export function FindingDetail({ result, finding: f, docsBase, triage, onTriage }: Props) {
  const fam = ruleFamily(f.rule);
  const lines =
    f.excerpt?.lines.map((text, i) => {
      const number = f.excerpt!.start_line + i;
      return { number, text: text ?? "", highlight: number === f.line };
    }) ?? [];
  return (
    <article aria-labelledby="finding-title" className="grid gap-6">
      <header>
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={f.severity} />
          <ConfidenceBadge confidence={f.confidence} />
          {f.symbolic_verdict && <span className="nx-badge">{verdictLabel(f.symbolic_verdict)}</span>}
        </div>
        <h2 id="finding-title" className="mt-3 text-xl font-semibold break-words">
          {f.title ?? baseRule(f.rule)}
        </h2>
        <p className="text-muted mt-1 text-sm break-all">
          <code>{f.rule}</code> in{" "}
          <a className="nx-link" href={sourceUrl(result, f.path, f.line)} rel="noopener">
            {f.path}
            {f.line !== null && `:${f.line}`}
          </a>
        </p>
        {f.explanation && <p className="text-fg-2 mt-3">{f.explanation}</p>}
        {f.source_kind && <p className="text-muted mt-1 text-sm">Source type: {sourceKindLabel(f.source_kind)}</p>}
      </header>

      {lines.length > 0 && <CodeViewer title={f.path} caption={`at ${result.target.commit.slice(0, 7)}`} lines={lines} />}

      {f.flow.length > 0 && (
        <section aria-labelledby="flow-title">
          <h3 id="flow-title" className="font-semibold">
            Flow ({f.flow.length} {f.flow.length === 1 ? "step" : "steps"})
          </h3>
          <ol className="mt-3 grid gap-3">
            {f.flow.map((s, i) => (
              <li key={i} className="border-line border-l-2 pl-4">
                <p className="text-muted text-xs tracking-wide uppercase">
                  {i + 1}. {STEP_LABEL[s.kind] ?? s.kind}
                  {s.symbol && (
                    <>
                      {" "}
                      · <code className="normal-case">{s.symbol}</code>
                    </>
                  )}
                </p>
                <a className="nx-link text-sm break-all" href={sourceUrl(result, s.path, s.line)} rel="noopener">
                  {s.path}
                  {s.line !== null && `:${s.line}`}
                </a>
                {s.snippet && (
                  <pre className="bg-code mt-1 overflow-x-auto rounded px-3 py-2 text-sm">
                    <code>{s.snippet}</code>
                  </pre>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {fam && (
        <section aria-labelledby="rule-title" className="nx-panel p-4">
          <h3 id="rule-title" className="font-semibold">
            About this rule: {fam.family}
          </h3>
          <p className="text-fg-2 mt-2 text-sm">{fam.summary}</p>
          <p className="mt-2 text-sm">
            <a className="nx-link" href={`${docsBase}${fam.doc}`}>
              Read the Nyx documentation
            </a>
          </p>
        </section>
      )}

      <section aria-labelledby="triage-title" className="nx-panel p-4">
        <h3 id="triage-title" className="font-semibold">
          Your triage
        </h3>
        <p className="text-muted mt-1 text-xs">Kept in this browser tab only. Nothing is sent to a server.</p>
        <fieldset className="mt-3 flex flex-wrap gap-3">
          <legend className="sr-only">Triage status</legend>
          {(Object.keys(TRIAGE_LABEL) as TriageStatus[]).map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm">
              <input type="radio" name={`triage-${f.id}`} checked={triage.status === s} onChange={() => onTriage({ ...triage, status: s })} />
              {TRIAGE_LABEL[s]}
            </label>
          ))}
        </fieldset>
        <label className="mt-3 block text-sm">
          <span className="nx-label">Note</span>
          <textarea className="nx-textarea w-full" rows={3} maxLength={2000} value={triage.note} onChange={(e) => onTriage({ ...triage, note: e.target.value })} />
        </label>
      </section>
    </article>
  );
}
