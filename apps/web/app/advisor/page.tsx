import type { Metadata } from "next";
import { Suspense } from "react";
import { AdvisorClient } from "./AdvisorClient";

export const metadata: Metadata = { title: "AI Advisor" };

export default function AdvisorPage() {
  return (
    <Suspense>
      <AdvisorClient />
    </Suspense>
  );
}
