"use client";

import { ErrorState } from "@/components/ui/Primitives.jsx";

export default function OwnerError({ reset }) {
  return (
    <div className="py-8">
      <ErrorState
        title="Could not load this Owner screen"
        message="Something unexpected happened while rendering this view. Your financial data is safe — tap Try Again."
        onRetry={() => reset?.()}
      />
    </div>
  );
}
