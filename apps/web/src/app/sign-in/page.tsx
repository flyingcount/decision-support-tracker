import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { signInAction } from "@/app/actions";

export default function SignInPage() {
  return (
    <main className="shell" style={{ maxWidth: 440 }}>
      <p className="muted" style={{ marginBottom: "0.35rem", letterSpacing: "0.08em", fontSize: "0.75rem" }}>
        DECISION COUNCIL OS
      </p>
      <h1 style={{ marginTop: 0, marginBottom: "0.5rem", fontSize: "1.85rem" }}>Operator sign in</h1>
      <p className="muted" style={{ marginTop: 0, marginBottom: "1.5rem" }}>
        M1 Foundation — authenticate to manage Decisions.
      </p>
      <AuthForm mode="sign-in" action={signInAction} />
      <p className="muted" style={{ marginTop: "1rem" }}>
        New install? <Link href="/sign-up">Create an operator</Link>
      </p>
    </main>
  );
}
