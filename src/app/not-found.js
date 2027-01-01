import Link from "next/link";
import { Building2 } from "lucide-react";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-card">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-soft text-primary">
          <Building2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-lg font-bold text-foreground">Page Not Found</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The page you requested doesn&apos;t exist or may have moved.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-hover"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
