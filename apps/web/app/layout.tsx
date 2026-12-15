import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/Header";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: { default: "movyebox", template: "%s · movyebox" },
  description: "Discover films from every language and country, with honest reviews and an AI advisor that explains its picks.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <Providers>
          <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
          <Header />
          <main id="main" className="mx-auto max-w-7xl px-4 pb-16">{children}</main>
          <footer className="border-t border-line px-4 py-6 text-xs text-muted">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
              <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer" className="font-semibold text-[#01b4e4]">TMDB</a>
              <span>This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
              <span className="ml-auto">AI suggestions are estimates, not guarantees.</span>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
