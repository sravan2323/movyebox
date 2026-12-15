"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = "w-full rounded-lg border border-line bg-panel px-3 py-2";

  return (
    <div className="mx-auto mt-12 max-w-sm">
      <h1 className="text-2xl font-bold">Create your account</h1>
      <form
        className="mt-6 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          const res = await fetch("/api/v1/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
          if (!res.ok) {
            setError((await res.json()).error ?? "Could not create the account.");
            setBusy(false);
            return;
          }
          await signIn("credentials", { email: f.email, password: f.password, redirect: false });
          router.push("/");
        }}
      >
        <label className="block text-sm">Email<input name="email" type="email" required autoComplete="email" className={input} /></label>
        <label className="block text-sm">Username<input name="username" required pattern="[A-Za-z0-9_]{3,32}" title="3 to 32 letters, numbers or underscores" autoComplete="username" className={input} /></label>
        <label className="block text-sm">Display name (optional)<input name="displayName" maxLength={80} className={input} /></label>
        <label className="block text-sm">Password<input name="password" type="password" required minLength={8} autoComplete="new-password" className={input} /></label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-accent py-2 font-medium text-ink disabled:opacity-60">Create account</button>
      </form>
      <p className="mt-4 text-sm text-muted">Already have one? <Link href="/login" className="text-accent">Sign in</Link></p>
    </div>
  );
}
