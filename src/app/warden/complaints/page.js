"use client";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { TicketsManager } from "@/components/features/TicketsManager.jsx";

export default function WardenComplaintsPage() {
  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Operational Complaints"
          description="Track maintenance, food/mess, billing queries, and leave notices."
        />
        <TicketsManager role="WARDEN" />
      </div>
    </>
  );
}
