"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CONDITIONS, type Category, type Condition, keysOf } from "@/lib/labels";
import { useAction } from "@/lib/useAction";
import { Modal } from "./Modal";

export type Listing = FunctionReturnType<typeof api.tools.mine>[number];

export function ToolForm({ listing, onClose }: { listing?: Listing; onClose: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const { busy, error, run } = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: String(form.get("name")),
      category: form.get("category") as Category,
      condition: form.get("condition") as Condition,
      description: String(form.get("description")),
    };
    const saved = await run(() =>
      listing ? update({ toolId: listing._id, ...input }) : create(input),
    );
    if (saved) onClose();
  }

  return (
    <Modal title={listing ? "Edit listing" : "List a tool"} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Name
          <input name="name" required minLength={2} maxLength={60} defaultValue={listing?.name} placeholder="Cordless drill" />
        </label>
        <div className="pair">
          <label>
            Category
            <select name="category" defaultValue={listing?.category}>
              {keysOf(CATEGORIES).map((key) => <option key={key} value={key}>{CATEGORIES[key]}</option>)}
            </select>
          </label>
          <label>
            Condition
            <select name="condition" defaultValue={listing?.condition ?? "good"}>
              {keysOf(CONDITIONS).map((key) => <option key={key} value={key}>{CONDITIONS[key]}</option>)}
            </select>
          </label>
        </div>
        <label>
          Short description
          <textarea name="description" rows={3} maxLength={300} defaultValue={listing?.description} placeholder="Comes with two batteries and a charger." />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button className="button" disabled={busy}>{listing ? "Save changes" : "List tool"}</button>
          <button type="button" className="button quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
