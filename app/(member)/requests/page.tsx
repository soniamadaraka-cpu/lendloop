"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { ActionButton } from "@/components/ActionButton";
import { LoanCard } from "@/components/LoanCard";
import { api } from "@/convex/_generated/api";

export default function RequestsPage() {
  const loans = useQuery(api.loans.myRequests);
  const cancel = useMutation(api.loans.cancel);

  return (
    <>
      <h1>My requests</h1>
      {loans === undefined && <p className="muted">Loading your requests…</p>}
      {loans?.length === 0 && (
        <p className="muted">You haven&apos;t asked for anything yet. <Link href="/tools">Browse the tools</Link>.</p>
      )}
      <ul className="loans">
        {loans?.map((loan) => (
          <LoanCard key={loan._id} loan={loan} who="From">
            {loan.status === "requested" && (
              <ActionButton quiet label="Cancel request" action={() => cancel({ loanId: loan._id })} />
            )}
          </LoanCard>
        ))}
      </ul>
    </>
  );
}
