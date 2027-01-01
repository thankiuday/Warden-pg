"use client";

import { ErrorState } from "@/components/ui/Primitives.jsx";

export default function TenantError({ reset }) {
  return (
    <div className="py-8">
      <ErrorState
        title="Could not load this page"
        message="We ran into a hiccup. Please check your internet connection and try again."
        onRetry={() => reset?.()}
      />
    </div>
  );
}
