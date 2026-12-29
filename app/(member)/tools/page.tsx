"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { ActionButton } from "@/components/ActionButton";
import { BorrowForm } from "@/components/BorrowForm";
import { CategoryIcon } from "@/components/CategoryIcon";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, CONDITIONS, type Category, keysOf } from "@/lib/labels";

export default function BrowsePage() {
  const [category, setCategory] = useState<Category>();
  const [wanted, setWanted] = useState<{ _id: Id<"tools">; name: string }>();
  const [sent, setSent] = useState(false);
  const tools = useQuery(api.tools.list, { category });
  const me = useQuery(api.users.me);
  const remove = useMutation(api.tools.remove);

  return (
    <>
      <h1>Tools nearby</h1>
      <div className="filters" role="group" aria-label="Filter by category">
        <button aria-pressed={!category} onClick={() => setCategory(undefined)}>All</button>
        {keysOf(CATEGORIES).map((key) => (
          <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>
            {CATEGORIES[key]}
          </button>
        ))}
      </div>
      {sent && (
        <p className="notice" role="status">
          Request sent. You can follow it in <Link href="/requests">My requests</Link>.
        </p>
      )}
      {tools === undefined && <p className="muted">Loading tools…</p>}
      {tools?.length === 0 && (
        <p className="muted">
          Nothing here yet. <Link href="/listings">List a tool</Link> to get things moving.
        </p>
      )}
      <ul className="cards">
        {tools?.map((tool) => (
          <li key={tool._id} className="card">
            <div className="card-top">
              <CategoryIcon category={tool.category} />
              <span className={tool.available ? "tag ok" : "tag"}>{tool.available ? "Available" : "On loan"}</span>
            </div>
            <h2>{tool.name}</h2>
            <p className="muted">{CATEGORIES[tool.category]} · {CONDITIONS[tool.condition]}</p>
            {tool.description && <p>{tool.description}</p>}
            <p className="lender">
              {tool.isMine ? "Your listing" : `From ${tool.lender}`}
              {tool.trustedLender && <span className="tag trusted">Trusted Lender</span>}
            </p>
            <div className="actions">
              {!tool.isMine && (
                <button className="button" onClick={() => { setSent(false); setWanted(tool); }}>
                  {tool.available ? "Borrow" : "Book for later"}
                </button>
              )}
              {me?.isAdmin && !tool.isMine && (
                <ActionButton
                  quiet
                  label="Remove"
                  confirm={`Remove "${tool.name}"? Open requests for it will be declined.`}
                  action={() => remove({ toolId: tool._id })}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
      {wanted && <BorrowForm tool={wanted} onClose={(done) => { setWanted(undefined); setSent(done); }} />}
    </>
  );
}
