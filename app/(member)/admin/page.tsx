"use client";

import { useMutation, useQuery } from "convex/react";
import { ActionButton } from "@/components/ActionButton";
import { api } from "@/convex/_generated/api";
import { STATUSES, dateRange, timeAgo } from "@/lib/labels";

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (!me) return <p className="muted">Loading…</p>;
  if (!me.isAdmin) return <p>This page is for admins.</p>;
  return <AdminPanels />;
}

function AdminPanels() {
  const loans = useQuery(api.admin.loans);
  const lenders = useQuery(api.admin.lenders);
  const problems = useQuery(api.admin.automationProblems);
  const setTrusted = useMutation(api.admin.setTrustedLender);

  return (
    <>
      <h1>Admin</h1>
      <p className="muted">To remove a listing, use the Remove button on the Browse page.</p>

      <section>
        <h2>Automation problems</h2>
        {problems?.length === 0 && <p className="muted">None. Every message went out.</p>}
        <ul className="plain">
          {problems?.map((problem) => (
            <li key={problem._id}>
              <strong>{problem.title}</strong> <span className="muted">{timeAgo(problem.at)}</span>
              <br />
              {problem.detail}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Lenders</h2>
        {lenders?.length === 0 && <p className="muted">No one has listed a tool yet.</p>}
        <ul className="plain">
          {lenders?.map((lender) => (
            <li key={lender._id} className="row">
              <span>
                <strong>{lender.firstName}</strong>{" "}
                {lender.trustedLender && <span className="tag trusted">Trusted Lender</span>}
                <br />
                <span className="muted">{lender.email} · {lender.listings} listed</span>
              </span>
              <ActionButton
                quiet
                label={lender.trustedLender ? "Remove trust" : "Mark as trusted"}
                action={() => setTrusted({ userId: lender._id, trusted: !lender.trustedLender })}
              />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>All loans</h2>
        {loans?.length === 0 && <p className="muted">No loans yet.</p>}
        {!!loans?.length && (
          <div className="scroll">
            <table>
              <thead>
                <tr><th>Tool</th><th>Lender</th><th>Borrower</th><th>Dates</th><th>Status</th></tr>
              </thead>
              <tbody>
                {loans.map((loan) => (
                  <tr key={loan._id}>
                    <td>{loan.tool}</td>
                    <td>{loan.lender}</td>
                    <td>{loan.borrower}</td>
                    <td>{dateRange(loan.startDate, loan.endDate)}</td>
                    <td>{loan.overdue ? <span className="tag late">Overdue</span> : STATUSES[loan.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
