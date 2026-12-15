"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useState } from "react";

export function Header() {
  const { data: session } = useSession();
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3">
        <Link href="/" className="text-lg font-bold tracking-tight text-accent">movyebox</Link>
        <nav aria-label="Primary" className="hidden gap-4 text-sm text-muted md:flex">
          <Link href="/" className="hover:text-white">Home</Link>
          <Link href="/search" className="hover:text-white">Discover</Link>
          <Link href="/advisor" className="hover:text-white">AI Advisor</Link>
        </nav>
        <form
          role="search"
          className="ml-auto flex-1 md:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <label htmlFor="global-search" className="sr-only">Search movies, people</label>
          <input
            id="global-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search movies, actors, directors…"
            className="w-full rounded-lg border border-line bg-panel px-3 py-2 text-sm placeholder:text-muted"
          />
        </form>
        {session ? (
          <button onClick={() => signOut()} className="text-sm text-muted hover:text-white">Sign out</button>
        ) : (
          <Link href="/login" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-ink">Sign in</Link>
        )}
      </div>
      <nav aria-label="Primary mobile" className="flex gap-4 px-4 pb-2 text-sm text-muted md:hidden">
        <Link href="/">Home</Link>
        <Link href="/search">Discover</Link>
        <Link href="/advisor">AI Advisor</Link>
      </nav>
    </header>
  );
}
