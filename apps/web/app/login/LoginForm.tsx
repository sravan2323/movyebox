"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

export function LoginForm({ google }: { google: boolean }) {
  const router = useRouter();
  const next = useSearchParams().get("callbackUrl") ?? "/";
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = "w-full rounded-lg border border-line bg-panel px-3 py-2";

  return (
    <div className="mx-auto mt-12 max-w-sm">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <p className="mt-1 text-sm text-muted">You can browse without an account. Sign in to rate, review and save films.</p>
      {google && (
        <button onClick={() => signIn("google", { callbackUrl: next })} className="mt-6 w-full rounded-lg border border-line py-2 hover:border-accent">
          Continue with Google
        </button>
      )}
      <form
        className="mt-6 space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const f = new FormData(e.currentTarget);
          const res = await signIn("credentials", { email: f.get("email"), password: f.get("password"), redirect: false });
          setBusy(false);
          if (res?.ok) router.push(next);
          else setError("Wrong email or password.");
        }}
      >
        <label className="block text-sm">Email<input name="email" type="email" required autoComplete="email" className={input} /></label>
        <label className="block text-sm">Password<input name="password" type="password" required autoComplete="current-password" className={input} /></label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-accent py-2 font-medium text-ink disabled:opacity-60">Sign in</button>
      </form>
      <p className="mt-4 text-sm text-muted">New here? <Link href="/register" className="text-accent">Create an account</Link></p>
    </div>
  );
}
