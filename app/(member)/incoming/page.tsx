"use client";

import { useMutation, useQuery } from "convex/react";
import { ActionButton } from "@/components/ActionButton";
import { LoanCard } from "@/components/LoanCard";
import { api } from "@/convex/_generated/api";

export default function IncomingPage() {
  const loans = useQuery(api.loans.incoming);
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);

  return (
    <>
      <h1>Incoming requests</h1>
      {loans === undefined && <p className="muted">Loading requests…</p>}
      {loans?.length === 0 && <p className="muted">Nobody has asked for your tools yet.</p>}
      <ul className="loans">
        {loans?.map((loan) => (
          <LoanCard key={loan._id} loan={loan} who="For">
            {loan.status === "requested" && (
              <>
                <ActionButton label="Approve" action={() => approve({ loanId: loan._id })} />
                <ActionButton quiet label="Decline" action={() => decline({ loanId: loan._id })} />
              </>
            )}
            {loan.status === "approved" && (
              <ActionButton
                label="Mark as returned"
                confirm={`Do you have "${loan.tool}" back?`}
                action={() => markReturned({ loanId: loan._id })}
              />
            )}
          </LoanCard>
        ))}
      </ul>
    </>
  );
}
