"use client";

import { useMutation } from "convex/react";
import { type FormEvent, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAction } from "@/lib/useAction";
import { Modal } from "./Modal";

function localToday(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function BorrowForm({ tool, onClose }: { tool: { _id: Id<"tools">; name: string }; onClose: (sent: boolean) => void }) {
  const request = useMutation(api.loans.request);
  const { busy, error, run } = useAction();
  const [startDate, setStartDate] = useState(localToday);
  const [endDate, setEndDate] = useState(startDate);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (await run(() => request({ toolId: tool._id, startDate, endDate }))) onClose(true);
  }

  return (
    <Modal title={`Borrow: ${tool.name}`} onClose={() => onClose(false)}>
      <form onSubmit={submit}>
        <div className="pair">
          <label>
            From
            <input
              type="date"
              required
              min={localToday()}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
            />
          </label>
          <label>
            Until
            <input type="date" required min={startDate} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </label>
        </div>
        <p className="muted">You can borrow for up to 30 days. The lender sees your email only if they approve.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button className="button" disabled={busy}>Send request</button>
          <button type="button" className="button quiet" onClick={() => onClose(false)}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
