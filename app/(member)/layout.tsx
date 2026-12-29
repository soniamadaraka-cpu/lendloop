"use client";

import { UserButton } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { api } from "@/convex/_generated/api";
import { useAction } from "@/lib/useAction";

const PAGES = [
  ["/tools", "Browse"],
  ["/listings", "My listings"],
  ["/requests", "My requests"],
  ["/incoming", "Incoming requests"],
] as const;

export default function MemberLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const ensureUser = useMutation(api.users.ensure);
  const { error, run } = useAction();

  useEffect(() => {
    if (isAuthenticated) void run(() => ensureUser());
    // Runs once per sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  const pages = me?.isAdmin ? [...PAGES, ["/admin", "Admin"] as const] : PAGES;

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <Link href="/" className="logo">
            LendLoop
          </Link>
          <nav aria-label="Main">
            {pages.map(([href, label]) => (
              <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
          <UserButton />
        </div>
      </header>
      <main className="wrap section">
        {error && <p className="error" role="alert">{error}</p>}
        {me ? children : !error && <p className="muted">Loading…</p>}
      </main>
    </>
  );
}
