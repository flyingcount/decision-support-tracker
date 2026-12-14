import Link from "next/link";
import { AuthForm } from "@/components/auth-form";
import { signUpAction } from "@/app/actions";

export default function SignUpPage() {
  return (
    <main className="shell" style={{ maxWidth: 440 }}>
      <p className="muted" style={{ marginBottom: "0.35rem", letterSpacing: "0.08em", fontSize: "0.75rem" }}>
        DECISION COUNCIL OS
      </p>
      <h1 style={{ marginTop: 0, marginBottom: "0.5rem", fontSize: "1.85rem" }}>Create operator</h1>
      <p className="muted" style={{ marginTop: 0, marginBottom: "1.5rem" }}>
        Single Operator principal for this install.
      </p>
      <AuthForm mode="sign-up" action={signUpAction} />
      <p className="muted" style={{ marginTop: "1rem" }}>
        Already registered? <Link href="/sign-in">Sign in</Link>
      </p>
    </main>
  );
}
