"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { ActionButton } from "@/components/ActionButton";
import { CategoryIcon } from "@/components/CategoryIcon";
import { type Listing, ToolForm } from "@/components/ToolForm";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, CONDITIONS } from "@/lib/labels";

export default function ListingsPage() {
  const listings = useQuery(api.tools.mine);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Listing | "new">();

  return (
    <>
      <div className="page-head">
        <h1>My listings</h1>
        <button className="button" onClick={() => setEditing("new")}>List a tool</button>
      </div>
      {listings === undefined && <p className="muted">Loading your listings…</p>}
      {listings?.length === 0 && <p className="muted">You haven&apos;t listed anything yet.</p>}
      <ul className="cards">
        {listings?.map((listing) => (
          <li key={listing._id} className="card">
            <div className="card-top">
              <CategoryIcon category={listing.category} />
              <span className={listing.available ? "tag ok" : "tag"}>{listing.available ? "Available" : "On loan"}</span>
            </div>
            <h2>{listing.name}</h2>
            <p className="muted">{CATEGORIES[listing.category]} · {CONDITIONS[listing.condition]}</p>
            {listing.description && <p>{listing.description}</p>}
            <div className="actions">
              <button className="button quiet" onClick={() => setEditing(listing)}>Edit</button>
              <ActionButton
                quiet
                label="Delete"
                confirm={`Delete "${listing.name}"? Open requests for it will be declined.`}
                action={() => remove({ toolId: listing._id })}
              />
            </div>
          </li>
        ))}
      </ul>
      {editing && (
        <ToolForm listing={editing === "new" ? undefined : editing} onClose={() => setEditing(undefined)} />
      )}
    </>
  );
}
