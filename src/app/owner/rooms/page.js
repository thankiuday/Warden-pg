"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuItemIcon,
  MenuTrigger,
} from "@/components/keyframery/menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/keyframery/table";
import { Download, MoreVertical, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { PropertySwitch } from "@/components/layout/PropertySwitch.jsx";
import { OccupancyManager } from "@/components/features/OccupancyManager.jsx";
import { SoftDeleteAccountSheet } from "@/components/features/SoftDeleteAccountSheet.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import {
  AppAvatar,
  AppPagination,
  Card,
  ErrorState,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

const PAGE_SIZE = 10;

export default function OwnerRoomsPage() {
  const [tenants, setTenants] = useState([]);
  const [tenantsError, setTenantsError] = useState("");
  const [page, setPage] = useState(1);
  const [occupancyKey, setOccupancyKey] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadTenants = useCallback(() => {
    setTenantsError("");
    apiFetch("/api/tenants?status=ALL")
      .then((res) => setTenants(res.tenants || []))
      .catch((err) => setTenantsError(err.message || "Could not load tenant directory."));
  }, []);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const pageCount = Math.max(1, Math.ceil(tenants.length / PAGE_SIZE));
  const paged = tenants.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <div className="space-y-5">
        <PropertySwitch active="rooms" />
        <PageHeader
          title="Tenants, Rooms & Bed Allocation"
          description="Manage room inventory, bed reservations, tenant onboarding, room shifts, and checkouts."
        />

        <OccupancyManager key={occupancyKey} role="OWNER" onDataChange={loadTenants} />

        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-foreground">
              Tenant Directory &amp; Statements ({tenants.length})
            </h2>
            <Link
              href="/owner/deleted-accounts"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              View Deleted
            </Link>
          </div>

          {/* Desktop Table */}
          {tenantsError ? (
            <ErrorState
              title="Could not load tenant directory"
              message={tenantsError}
              onRetry={loadTenants}
            />
          ) : (
            <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Deposit</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((t) => (
                  <TableRow key={t._id}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <AppAvatar name={t.name} src={t.profilePhotoUrl} sizeClass="h-8 w-8" />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{t.name}</p>
                          <p className="tabular-nums text-[11px] text-muted-foreground">{t.phone}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {t.buildingName ? (
                        <span className="block text-[11px] font-semibold text-foreground">
                          {t.buildingName}
                        </span>
                      ) : null}
                      Room {t.roomNumber || "-"} · Bed {t.bedNumber || "-"}
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {formatDateDDMMMYYYY(t.joiningDate)}
                    </TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {formatINR(t.securityDeposit)}
                    </TableCell>
                    <TableCell className="tabular-nums font-semibold text-foreground">
                      {formatINR(t.outstandingPaise || 0)}
                    </TableCell>
                    <TableCell>
                      <StatusPill status={t.status} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-2 text-xs">
                        <a
                          href={`/api/tenants/${t._id}/statement?format=html`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" /> Statement
                        </a>
                        {t.kycDocUrl && (
                          <a
                            href={t.kycDocUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-muted-foreground hover:text-foreground hover:underline"
                          >
                            KYC
                          </a>
                        )}
                        <Menu
                          onAction={(act) => {
                            if (act === "delete") setDeleteTarget(t);
                          }}
                        >
                          <MenuTrigger
                            aria-label={`Account actions for ${t.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg px-0 text-muted-foreground shadow-none hover:bg-muted hover:text-foreground"
                          >
                            <MoreVertical className="h-4 w-4" aria-hidden="true" />
                          </MenuTrigger>
                          <MenuContent>
                            <MenuItem value="delete" destructive>
                              <MenuItemIcon>
                                <Trash2 aria-hidden="true" />
                              </MenuItemIcon>
                              Delete Account
                            </MenuItem>
                          </MenuContent>
                        </Menu>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Card Grid */}
          <div className="grid gap-3 md:hidden">
            {paged.map((t) => (
              <div key={t._id} className="rounded-xl border border-border bg-background/50 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5">
                    <AppAvatar name={t.name} src={t.profilePhotoUrl} />
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-bold text-foreground">{t.name}</p>
                      <p className="tabular-nums text-xs text-muted-foreground">
                        {t.phone} · {t.buildingName ? `${t.buildingName} · ` : ""}Room{" "}
                        {t.roomNumber || "-"} Bed {t.bedNumber || "-"}
                      </p>
                      <p className="tabular-nums mt-1 text-xs text-foreground">
                        Due: <strong>{formatINR(t.outstandingPaise || 0)}</strong> · Deposit:{" "}
                        {formatINR(t.securityDeposit)}
                      </p>
                      {t.kycIdMasked && (
                        <p className="tabular-nums mt-0.5 text-[11px] text-muted-foreground">
                          KYC: {t.kycIdMasked} ({t.policeVerificationStatus})
                        </p>
                      )}
                    </div>
                  </div>
                  <StatusPill status={t.status} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={`/api/tenants/${t._id}/statement?format=html`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-primary hover:underline sm:min-h-[36px]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" /> Statement
                    </a>
                    {t.kycDocUrl && (
                      <a
                        href={t.kycDocUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[44px] items-center font-semibold text-muted-foreground hover:underline sm:min-h-[36px]"
                      >
                        View KYC Doc
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(t)}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2.5 font-semibold text-danger transition hover:bg-danger-soft sm:min-h-[36px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          <AppPagination
            page={page}
            pageCount={pageCount}
            onPageChange={setPage}
            ariaLabel="Tenant directory pagination"
          />
            </>
          )}
        </Card>
      </div>

      <SoftDeleteAccountSheet
        account={deleteTarget}
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => {
          loadTenants();
          setOccupancyKey((k) => k + 1);
        }}
      />
    </>
  );
}
