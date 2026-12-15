import Link from "next/link";
import { getSession } from "@/lib/auth";
import { listDueReviewsForOperator } from "@/lib/learning";

/** Site-wide in-app reminder when decision reviews are overdue or due today. */
export async function ReviewReminderBanner() {
  let due: Awaited<ReturnType<typeof listDueReviewsForOperator>> = [];
  try {
    const session = await getSession();
    if (!session) return null;
    due = await listDueReviewsForOperator(session.id, { soonDays: 0 });
  } catch {
    // Never break page rendering because the reminder query failed.
    return null;
  }
  if (due.length === 0) return null;

  const overdue = due.filter((d) => d.state === "overdue").length;
  const first = due[0];
  return (
    <div
      role="status"
      style={{
        padding: "0.6rem 1rem",
        background: "color-mix(in srgb, var(--warn) 16%, var(--bg))",
        borderBottom: "1px solid color-mix(in srgb, var(--warn) 40%, transparent)",
        textAlign: "center",
        fontSize: "0.9rem",
      }}
    >
      {due.length === 1
        ? overdue
          ? "1 decision review is overdue: "
          : "1 decision review is due today: "
        : `${due.length} decision reviews are due (${overdue} overdue). Next: `}
      <Link href={`/decisions/${first.decisionId}/review`} style={{ fontWeight: 600 }}>
        {first.question}
      </Link>
      {due.length > 1 ? (
        <>
          {" · "}
          <Link href="/decisions">See all</Link>
        </>
      ) : null}
    </div>
  );
}
