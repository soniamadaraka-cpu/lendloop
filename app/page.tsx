"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { CategoryIcon } from "@/components/CategoryIcon";
import { Loop } from "@/components/Loop";
import { api } from "@/convex/_generated/api";
import { CATEGORIES } from "@/lib/labels";

export default function Home() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <main>
      <div className="hero">
        <div className="wrap hero-grid">
          <div>
            <p className="logo">LendLoop</p>
            <h1>Borrow what you need. Lend what you don&apos;t.</h1>
            <Show when="signed-out">
              <SignInButton mode="modal" forceRedirectUrl="/tools" signUpForceRedirectUrl="/tools">
                <button className="button big">Sign in to lend or borrow</button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Link className="button big" href="/tools">
                Go to the tools
              </Link>
            </Show>
          </div>
          <Loop />
        </div>
      </div>

      <section className="wrap section">
        <h2>Available now</h2>
        {tools === undefined && <p className="muted">Loading tools…</p>}
        {tools?.length === 0 && (
          <p className="muted">Nothing is listed yet. Sign in to add the first tool.</p>
        )}
        <ul className="public-list">
          {tools?.map((tool, i) => (
            <li key={i}>
              <CategoryIcon category={tool.category} size={36} />
              <span>
                <strong>{tool.name}</strong>
                <br />
                <span className="muted">{CATEGORIES[tool.category]}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
