"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/ui/Primitives.jsx";

export default function GlobalError({ error, reset }) {
  useEffect(() => {
    if (error) console.error("[APP_ERROR_BOUNDARY]", error);
  }, [error]);

  const devDetail =
    process.env.NODE_ENV !== "production" && error?.message
      ? ` (${error.message})`
      : "";

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <ErrorState
          title="Something didn't load properly"
          message={`We ran into an unexpected hiccup. Please check your connection and try again — your financial records are safe.${devDetail}`}
          onRetry={() => reset?.()}
        />
      </div>
    </div>
  );
}
