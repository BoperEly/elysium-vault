/**
 * Elysium Vault — Presentational Design-System Components
 *
 * PRESENTATIONAL ONLY. No wagmi, no viem, no react-query, no fetch,
 * no routing, no transaction logic in this file. Every component takes
 * plain props from its caller (App.tsx / page components) and renders
 * markup + the classes defined in ../style.css.
 *
 * Accessibility: buttons are real <button>s, dialogs use role="dialog"
 * + aria-modal, tables use <th scope>, status text uses role="status"
 * where it is live, and every interactive element has a visible
 * :focus-visible state via the stylesheet.
 */

import type { ReactNode } from "react";

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "text";
export type ButtonSize = "sm" | "md" | "lg";

export function Button({
  variant = "secondary",
  size = "md",
  disabled = false,
  busy = false,
  type = "button",
  onClick,
  children,
  ariaLabel,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  busy?: boolean;
  type?: "button" | "submit" | "reset";
  onClick?: () => void;
  children: ReactNode;
  ariaLabel?: string;
}) {
  const cls = ["button", variant, size].filter(Boolean).join(" ");
  return (
    <button
      type={type}
      className={cls}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {busy ? <span className="button-spinner" aria-hidden="true" /> : null}
      <span className="button-label">{children}</span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Pill / Badge                                                        */
/* ------------------------------------------------------------------ */

export type PillTone = "neutral" | "mint" | "warn" | "danger" | "muted";

export function Pill({
  tone = "neutral",
  children,
}: {
  tone?: PillTone;
  children: ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: PillTone;
  children: ReactNode;
}) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

/* ------------------------------------------------------------------ */
/* RiskBadge                                                           */
/* ------------------------------------------------------------------ */

export type RiskLevel = "low" | "moderate" | "elevated" | "high" | "unknown";

const RISK_LABEL: Record<RiskLevel, string> = {
  low: "Low risk",
  moderate: "Moderate risk",
  elevated: "Elevated risk",
  high: "High risk",
  unknown: "Risk unrated",
};

export function RiskBadge({ level }: { level: RiskLevel }) {
  const tone: PillTone =
    level === "low"
      ? "mint"
      : level === "moderate"
        ? "neutral"
        : level === "elevated"
          ? "warn"
          : level === "high"
            ? "danger"
            : "muted";
  return <Pill tone={tone}>{RISK_LABEL[level]}</Pill>;
}

/* ------------------------------------------------------------------ */
/* StatCard — visual replacement for the Metric export in App.tsx.    */
/* App.tsx keeps exporting Metric for back-compat; new screens use    */
/* StatCard. Both render the same data, StatCard only looks better.    */
/* ------------------------------------------------------------------ */

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "default" | "mint" | "warn" | "danger";
}) {
  return (
    <div className={`stat-card stat-${tone}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SectionPanel                                                        */
/* ------------------------------------------------------------------ */

export function SectionPanel({
  title,
  eyebrow,
  action,
  children,
  padded = true,
}: {
  title?: ReactNode;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  padded?: boolean;
}) {
  return (
    <section className={`panel section-panel${padded ? "" : " panel-flush"}`}>
      {title || eyebrow || action ? (
        <header className="panel-head">
          <div>
            {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
            {title ? <h2 className="panel-title">{title}</h2> : null}
          </div>
          {action ? <div className="panel-action">{action}</div> : null}
        </header>
      ) : null}
      <div className="panel-body">{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* DataTable                                                           */
/* ------------------------------------------------------------------ */

export type TableColumn<T> = {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  /** Render a cell. Keep numbers right-aligned and tabular. */
  render: (row: T) => ReactNode;
};

export function DataTable<T extends { id: string }>({
  columns,
  rows,
  caption,
  empty,
}: {
  columns: Array<TableColumn<T>>;
  rows: T[];
  caption?: string;
  empty?: ReactNode;
}) {
  if (rows.length === 0) {
    return (
      <div className="table-empty">
        {empty ?? <EmptyState title="No rows" body="There is nothing to show here yet." />}
      </div>
    );
  }
  return (
    <div className="table-wrap" role="region" aria-label={caption ?? "Data table"} tabIndex={0}>
      <table className="data-table">
        {caption ? <caption className="table-caption">{caption}</caption> : null}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={`align-${c.align ?? "left"}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td key={c.key} className={`align-${c.align ?? "left"}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* EmptyState / LoadingSkeleton / Notice                               */
/* ------------------------------------------------------------------ */

export function EmptyState({
  title,
  body,
  action,
  icon,
}: {
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty" role="status">
      {icon ? <div className="empty-icon" aria-hidden="true">{icon}</div> : null}
      <div className="empty-title">{title}</div>
      {body ? <p className="empty-body">{body}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  );
}

export function LoadingSkeleton({
  lines = 3,
  label = "Loading",
}: {
  lines?: number;
  label?: string;
}) {
  return (
    <div className="skeleton-block" role="status" aria-label={label}>
      <span className="sr-only">{label}…</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton-line" style={{ width: `${96 - i * 14}%` }} aria-hidden="true" />
      ))}
    </div>
  );
}

export type NoticeTone = "info" | "warn" | "danger" | "success";

export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: NoticeTone;
  title?: string;
  children: ReactNode;
}) {
  return (
    <div className={`notice notice-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      {title ? <div className="notice-title">{title}</div> : null}
      <div className="notice-body">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SegmentedControl — deposit / withdraw / withdraw-all                */
/* ------------------------------------------------------------------ */

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
}: {
  options: Array<{ value: T; label: string; disabled?: boolean }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
}) {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={value === opt.value}
          className={`segmented-item${value === opt.value ? " is-active" : ""}`}
          disabled={disabled || opt.disabled}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* AmountField                                                         */
/* ------------------------------------------------------------------ */

export function AmountField({
  id,
  label,
  value,
  onChange,
  assetLabel,
  maxLabel,
  onMax,
  disabled = false,
  placeholder = "0.00",
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  assetLabel: string;
  maxLabel?: string;
  onMax?: () => void;
  disabled?: boolean;
  placeholder?: string;
  hint?: ReactNode;
}) {
  return (
    <div className="field amount-field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="amount-input">
        <input
          id={id}
          className="amount-value"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        <span className="amount-asset">{assetLabel}</span>
        {onMax ? (
          <button type="button" className="text-button amount-max" disabled={disabled} onClick={onMax}>
            {maxLabel ?? "Max"}
          </button>
        ) : null}
      </div>
      {hint ? <div className="field-hint" id={`${id}-hint`}>{hint}</div> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ConfirmDialog — renders the .preview confirm flow as a dialog.     */
/* Caller owns open/close state and the confirm action.                */
/* ------------------------------------------------------------------ */

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  busy = false,
  danger = false,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="dialog-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="preview dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="panel-title">{title}</h2>
        <div className="dialog-body">{children}</div>
        <div className="dialog-actions">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} busy={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* TxStatus — transaction state (pending / confirmed / failed).        */
/* Mirrors the .tx-state class already used in App.tsx.                */
/* ------------------------------------------------------------------ */

export type TxStateKind = "idle" | "pending" | "confirmed" | "failed";

export function TxStatus({
  kind,
  hash,
  message,
  explorerUrl,
}: {
  kind: TxStateKind;
  hash?: string;
  message?: ReactNode;
  explorerUrl?: string;
}) {
  if (kind === "idle") return null;
  return (
    <div className={`tx-state tx-${kind}`} role="status">
      <span className="tx-dot" aria-hidden="true" />
      <div className="tx-copy">
        {message ? <div className="tx-message">{message}</div> : null}
        {hash ? (
          <div className="tx-hash">
            {explorerUrl ? (
              <a href={explorerUrl} target="_blank" rel="noreferrer">
                {hash}
              </a>
            ) : (
              hash
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* NetworkStatus — RPC / chain freshness pill in the top bar.          */
/* Props are plain values; the caller (App.tsx) owns the query.        */
/* ------------------------------------------------------------------ */

export function NetworkStatus({
  chainName,
  online,
  fresh,
  staleSeconds,
}: {
  chainName: string;
  online: boolean;
  fresh: boolean;
  staleSeconds?: number;
}) {
  const label = !online
    ? `${chainName} · RPC offline`
    : !fresh
      ? `${chainName} · Stale${staleSeconds !== undefined ? ` ${staleSeconds}s` : ""}`
      : `${chainName} · Live`;
  return (
    <span className={`network${online && fresh ? " online" : ""}`} role="status">
      <span className="network-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
