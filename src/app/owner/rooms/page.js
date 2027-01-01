"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Eye, Phone, Search, Trash2, Users } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { PropertySwitch } from "@/components/layout/PropertySwitch.jsx";
import { OccupancyManager } from "@/components/features/OccupancyManager.jsx";
import { SoftDeleteAccountSheet } from "@/components/features/SoftDeleteAccountSheet.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import {
  AppAvatar,
  BottomSheet,
  Button,
  EmptyState,
  ErrorState,
  InputField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  GroupedList,
  GroupedListRow,
  HorizontalChipRail,
  MediaPreviewSheet,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR } from "@/lib/clientFormat.js";

const LOAD_STEP = 15;

export default function OwnerRoomsPage() {
  const [tenants, setTenants] = useState([]);
  const [tenantsError, setTenantsError] = useState("");
  const [activeTab, setActiveTab] = useState("map"); // "map" | "directory"
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");
  const [visibleCount, setVisibleCount] = useState(LOAD_STEP);

  const [occupancyKey, setOccupancyKey] = useState(0);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [previewKyc, setPreviewKyc] = useState(null);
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

  const counts = useMemo(() => {
    const map = { ACTIVE: 0, CHECKED_OUT: 0, ALL: tenants.length };
    for (const t of tenants) {
      if (t.status === "ACTIVE") map.ACTIVE += 1;
      else if (t.status === "CHECKED_OUT") map.CHECKED_OUT += 1;
    }
    return map;
  }, [tenants]);

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenants.filter((t) => {
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(t.name || "").toLowerCase().includes(q) ||
        String(t.phone || "").includes(q) ||
        String(t.roomNumber || "").toLowerCase().includes(q) ||
        String(t.buildingName || "").toLowerCase().includes(q)
      );
    });
  }, [tenants, statusFilter, searchQuery]);

  const displayed = filteredTenants.slice(0, visibleCount);
  const remaining = Math.max(0, filteredTenants.length - displayed.length);

  return (
    <>
      <div className="space-y-4">
        <PropertySwitch active="rooms" />
        <PageHeader
          title="Tenants, Rooms & Bed Allocation"
          description="Manage room inventory, bed reservations, tenant onboarding, room shifts, and checkouts."
        />

        {/* Crisp 2-tab split eliminates giant double scroll stack */}
        <HorizontalChipRail
          sticky
          ariaLabel="Rooms and tenant views"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            { value: "map", label: "Bed Map" },
            { value: "directory", label: "Directory", count: tenants.length },
          ]}
        />

        {activeTab === "map" ? (
          <OccupancyManager key={occupancyKey} role="OWNER" onDataChange={loadTenants} />
        ) : (
          <div className="space-y-3.5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <InputField
                  id="tenant-dir-search"
                  placeholder="Search name, phone, or room…"
                  value={searchQuery}
                  onValueChange={(v) => {
                    setSearchQuery(v);
                    setVisibleCount(LOAD_STEP);
                  }}
                  clearable
                  className="[&_input]:pl-10"
                />
              </div>
              <Link
                href="/owner/deleted-accounts"
                className="tap-press inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Deleted Accounts
              </Link>
            </div>

            <HorizontalChipRail
              ariaLabel="Filter residents"
              value={statusFilter}
              onChange={(v) => {
                setStatusFilter(v || "ACTIVE");
                setVisibleCount(LOAD_STEP);
              }}
              options={[
                { value: "ACTIVE", label: "Active", count: counts.ACTIVE },
                { value: "CHECKED_OUT", label: "Checked Out", count: counts.CHECKED_OUT },
                { value: "ALL", label: "All", count: counts.ALL },
              ]}
            />

            {tenantsError ? (
              <ErrorState
                title="Could not load tenant directory"
                message={tenantsError}
                onRetry={loadTenants}
              />
            ) : displayed.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No matching tenants"
                description="Try clearing the search or switching the status chip."
              />
            ) : (
              <div className="space-y-3">
                <GroupedList>
                  {displayed.map((t) => (
                    <GroupedListRow
                      key={t._id}
                      onClick={() => setSelectedTenant(t)}
                      leading={<AppAvatar name={t.name} src={t.profilePhotoUrl} sizeClass="h-10 w-10" />}
                      title={t.name}
                      subtitle={`${t.buildingName ? `${t.buildingName} · ` : ""}Rm ${t.roomNumber || "-"} Bed ${t.bedNumber || "-"} · ${t.phone}`}
                      trailing={
                        <div className="text-right">
                          <p
                            className={`tabular-nums font-display text-sm font-bold ${
                              (t.outstandingPaise || 0) > 0 ? "text-danger" : "text-success"
                            }`}
                          >
                            {formatINR(t.outstandingPaise || 0)}
                          </p>
                          <StatusPill status={t.status} className="mt-0.5 h-5 px-2 text-[10px]" />
                        </div>
                      }
                    />
                  ))}
                </GroupedList>

                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + LOAD_STEP)}
                    className="tap-press flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-border bg-surface text-xs font-bold text-foreground shadow-card hover:bg-muted"
                  >
                    Show more ({remaining} remaining)
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Resident Detail Sheet */}
      <BottomSheet
        open={Boolean(selectedTenant)}
        onClose={() => setSelectedTenant(null)}
        title={selectedTenant?.name || "Resident"}
        subtitle={
          selectedTenant
            ? `${selectedTenant.phone} · Rm ${selectedTenant.roomNumber || "-"} Bed ${selectedTenant.bedNumber || "-"}`
            : ""
        }
      >
        {selectedTenant && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-background p-3 text-center text-xs">
              <div>
                <span className="text-muted-foreground">Due</span>
                <p className="tabular-nums mt-0.5 font-bold text-danger">
                  {formatINR(selectedTenant.outstandingPaise || 0)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Deposit</span>
                <p className="tabular-nums mt-0.5 font-bold text-success">
                  {formatINR(selectedTenant.securityDeposit || 0)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Joined</span>
                <p className="tabular-nums mt-0.5 font-bold text-foreground">
                  {formatDateDDMMMYYYY(selectedTenant.joiningDate)}
                </p>
              </div>
            </div>

            {selectedTenant.kycIdMasked && (
              <div className="flex items-center justify-between rounded-xl bg-muted/60 px-3.5 py-2.5 text-xs">
                <span className="text-muted-foreground">KYC ID</span>
                <span className="tabular-nums font-bold text-foreground">
                  {selectedTenant.kycIdMasked} ({selectedTenant.policeVerificationStatus})
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {selectedTenant.phone && (
                <a
                  href={`tel:${selectedTenant.phone}`}
                  className="tap-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface text-xs font-bold text-foreground hover:bg-muted"
                >
                  <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                  Call Resident
                </a>
              )}
              <a
                href={`/api/tenants/${selectedTenant._id}/statement?format=html`}
                target="_blank"
                rel="noreferrer"
                className="tap-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-border bg-surface text-xs font-bold text-primary hover:bg-primary-soft"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Statement
              </a>
            </div>

            {selectedTenant.kycDocUrl && (
              <button
                type="button"
                onClick={() =>
                  setPreviewKyc({
                    src: selectedTenant.kycDocUrl,
                    title: `KYC · ${selectedTenant.name}`,
                    subtitle: selectedTenant.kycIdMasked,
                  })
                }
                className="tap-press flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background text-xs font-bold text-foreground"
              >
                <Eye className="h-4 w-4 text-primary" aria-hidden="true" />
                Preview KYC Document
              </button>
            )}

            <SheetFooterBar>
              <Button
                variant="danger"
                className="w-full"
                onClick={() => {
                  const target = selectedTenant;
                  setSelectedTenant(null);
                  setDeleteTarget(target);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete Account
              </Button>
            </SheetFooterBar>
          </div>
        )}
      </BottomSheet>

      <MediaPreviewSheet
        open={Boolean(previewKyc)}
        onClose={() => setPreviewKyc(null)}
        src={previewKyc?.src}
        title={previewKyc?.title}
        subtitle={previewKyc?.subtitle}
      />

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
