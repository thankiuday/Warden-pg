"use client";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { ClaimsVerifier } from "@/components/features/ClaimsVerifier.jsx";

export default function WardenVerifyPage() {
  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Verify Warden QR Payments"
          description="Only payments submitted to Warden UPI QR are visible here."
        />
        <ClaimsVerifier role="WARDEN" />
      </div>
    </>
  );
}
