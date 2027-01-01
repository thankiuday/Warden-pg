"use client";

import { ErrorState } from "@/components/ui/Primitives.jsx";

export default function WardenError({ reset }) {
  return (
    <div className="py-8">
      <ErrorState
        title="Could not load this Warden screen"
        message="Please check your connection and tap Try Again."
        onRetry={() => reset?.()}
      />
    </div>
  );
}
