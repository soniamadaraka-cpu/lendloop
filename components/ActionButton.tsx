"use client";

import { useAction } from "@/lib/useAction";

/** A button for one server call. It shows its own error and can ask first. */
export function ActionButton(props: { label: string; action: () => Promise<unknown>; quiet?: boolean; confirm?: string }) {
  const { busy, error, run } = useAction();
  return (
    <span className="action">
      <button
        className={props.quiet ? "button quiet" : "button"}
        disabled={busy}
        onClick={() => {
          if (!props.confirm || window.confirm(props.confirm)) void run(props.action);
        }}
      >
        {props.label}
      </button>
      {error && <span className="error" role="alert">{error}</span>}
    </span>
  );
}
