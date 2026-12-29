import type { FunctionReturnType } from "convex/server";
import type { ReactNode } from "react";
import type { api } from "@/convex/_generated/api";
import { STATUSES, activityText, dateRange } from "@/lib/labels";

type Loan = FunctionReturnType<typeof api.loans.incoming>[number];

export function LoanCard({ loan, who, children }: { loan: Loan; who: string; children?: ReactNode }) {
  return (
    <li className="loan">
      <div className="loan-main">
        <h2>{loan.tool}</h2>
        <p className="muted">{who} {loan.otherPerson} · {dateRange(loan.startDate, loan.endDate)}</p>
        {loan.otherEmail && (
          <p>Arrange the handover: <a href={`mailto:${loan.otherEmail}`}>{loan.otherEmail}</a></p>
        )}
        {loan.activity.length > 0 && (
          <ul className="activity" aria-label="Recent notifications">
            {loan.activity.map((item) => (
              <li key={item._id} className={item.status === "failed" ? "failed" : undefined}>{activityText(item)}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="loan-side">
        <span className={loan.overdue ? "tag late" : loan.status === "approved" ? "tag ok" : "tag"}>
          {loan.overdue ? "Overdue" : STATUSES[loan.status]}
        </span>
        <div className="actions">{children}</div>
      </div>
    </li>
  );
}
