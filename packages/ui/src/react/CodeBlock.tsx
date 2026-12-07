import { useState } from "react";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="nx-btn nx-btn-ghost nx-btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
      aria-label={copied ? "Copied" : `${label} to clipboard`}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

export type CodeLine = { number: number; text: string; highlight?: boolean };

/**
 * Plain-text code viewer. Text is rendered as React text nodes, never as HTML,
 * so scanned source and scanner messages cannot inject markup.
 */
export function CodeViewer({ title, lines, caption }: { title?: string; lines: CodeLine[]; caption?: string }) {
  return (
    <figure className="nx-code" aria-label={title ? `Code from ${title}` : "Code excerpt"}>
      {title && (
        <figcaption className="nx-code-title">
          <span className="truncate">{title}</span>
          {caption && <span>{caption}</span>}
        </figcaption>
      )}
      <pre>
        <code>
          {lines.map((l) => (
            <span
              key={l.number}
              className={`grid grid-cols-[3.5rem_1fr] ${l.highlight ? "bg-high-soft" : ""}`}
              data-line={l.number}
            >
              <span className="select-none pr-4 text-right text-subtle" aria-hidden="true">
                {l.number}
              </span>
              <span className="whitespace-pre">{l.text}</span>
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}
