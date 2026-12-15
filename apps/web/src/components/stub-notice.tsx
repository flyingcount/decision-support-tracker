/** Shown wherever council or assessment output came from the stub (no AI configured). */
export function StubNotice({ what }: { what: string }) {
  return (
    <div
      role="note"
      style={{
        padding: "0.65rem 0.85rem",
        borderRadius: 8,
        border: "1px solid color-mix(in srgb, var(--warn) 45%, transparent)",
        background: "color-mix(in srgb, var(--warn) 12%, transparent)",
        fontSize: "0.9rem",
      }}
    >
      <strong>Placeholder output.</strong> {what} came from the built-in stub, not an AI model, so it
      is generic and does not reflect your decision. Set <code>OPENAI_API_KEY</code> on the server
      and re-run to get real analysis.
    </div>
  );
}

export function StubBadge() {
  return (
    <span
      className="badge"
      style={{
        color: "var(--warn)",
        borderColor: "color-mix(in srgb, var(--warn) 35%, transparent)",
        background: "color-mix(in srgb, var(--warn) 14%, transparent)",
      }}
    >
      stub
    </span>
  );
}
