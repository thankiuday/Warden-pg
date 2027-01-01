"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  Plus,
  Search,
  TrendingUp,
  UserPlus,
  Utensils,
  Wallet,
  Wrench,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  BottomSheet,
  Button,
  EmptyState,
  InputField,
  NumberField,
  SelectField,
  StatusPill,
} from "@/components/ui/Primitives.jsx";
import {
  FeedSkeleton,
  HorizontalChipRail,
  MonthStepper,
  PullToRefresh,
  SheetFooterBar,
} from "@/components/ui/mobile";
import { formatDateDDMMMYYYY, formatINR, getCurrentMonthIst } from "@/lib/clientFormat.js";
import { buildWhatsappUrl } from "@/lib/whatsapp.js";

export function OperationsHub({ role = "OWNER" }) {
  const { showToast } = useToast();
  const isOwner = role === "OWNER";

  const [activeTab, setActiveTab] = useState(isOwner ? "pnl" : "leads");
  const [billingMonth, setBillingMonth] = useState(getCurrentMonthIst());
  const [loading, setLoading] = useState(true);

  // Quick search
  const [searchQ, setSearchQ] = useState("");
  const [searchRes, setSearchRes] = useState(null);

  // Tab data
  const [pnl, setPnl] = useState({ rows: [], totals: null });
  const [leads, setLeads] = useState([]);
  const [assets, setAssets] = useState([]);
  const [salaries, setSalaries] = useState({ payments: [], staffList: [], totalPaise: 0 });
  const [visitors, setVisitors] = useState([]);
  const [messStats, setMessStats] = useState(null);

  // Modals
  const [leadSheet, setLeadSheet] = useState(false);
  const [leadForm, setLeadForm] = useState({ name: "", phone: "", preferredRoomType: "AC", notes: "" });

  const [assetSheet, setAssetSheet] = useState(false);
  const [assetForm, setAssetForm] = useState({
    title: "",
    category: "AC_SERVICE",
    intervalDays: "90",
    nextDueDate: "",
    vendorName: "",
  });

  const [salarySheet, setSalarySheet] = useState(false);
  const [salaryForm, setSalaryForm] = useState({ staffId: "", type: "SALARY", amountRupees: "", paymentMode: "CASH" });

  const [visitorSheet, setVisitorSheet] = useState(false);
  const [visitorForm, setVisitorForm] = useState({ kind: "VISITOR", visitorName: "", visitorPhone: "", roomNumber: "", purpose: "" });

  const loadTab = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === "pnl" && isOwner) {
        const res = await apiFetch(`/api/analytics/pnl?billingMonth=${billingMonth}`);
        setPnl({ rows: res.rows || [], totals: res.totals || null });
      } else if (activeTab === "leads") {
        const res = await apiFetch("/api/leads");
        setLeads(res.leads || []);
      } else if (activeTab === "assets") {
        const res = await apiFetch("/api/assets");
        setAssets(res.assets || []);
      } else if (activeTab === "salaries" && isOwner) {
        const res = await apiFetch(`/api/staff/salaries?billingMonth=${billingMonth}`);
        setSalaries({ payments: res.payments || [], staffList: res.staffList || [], totalPaise: res.totalPaise || 0 });
        if (res.staffList?.[0]) {
          setSalaryForm((p) => (p.staffId ? p : { ...p, staffId: res.staffList[0]._id }));
        }
      } else if (activeTab === "visitors") {
        const res = await apiFetch("/api/visitors");
        setVisitors(res.logs || []);
      } else if (activeTab === "mess") {
        const res = await apiFetch("/api/mess/skips");
        setMessStats(res);
      }
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [activeTab, billingMonth, isOwner, showToast]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const runSearch = async (e) => {
    e.preventDefault();
    if (searchQ.trim().length < 2) {
      setSearchRes(null);
      return;
    }
    try {
      const res = await apiFetch(`/api/search?q=${encodeURIComponent(searchQ.trim())}`);
      setSearchRes(res.results);
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  const tabs = [
    ...(isOwner ? [{ value: "pnl", label: "Building P&L" }] : []),
    { value: "leads", label: "Leads" },
    { value: "assets", label: "Maintenance" },
    ...(isOwner ? [{ value: "salaries", label: "Salaries" }] : []),
    { value: "visitors", label: "Visitors" },
    { value: "mess", label: "Mess" },
  ];

  return (
    <PullToRefresh onRefresh={loadTab}>
      <div className="space-y-4">
        <PageHeader
          title="PG Operations Hub"
          description="Building P&L, enquiries, maintenance schedules, salaries, visitors, and mess headcount."
        />

        {/* Quick Search Bar */}
        <form onSubmit={runSearch} className="flex gap-2">
          <div className="flex-1">
            <InputField
              id="ops-search"
              placeholder="Search tenant, room, UTR, ticket..."
              value={searchQ}
              onValueChange={(v) => {
                setSearchQ(v);
                if (!v.trim()) setSearchRes(null);
              }}
            />
          </div>
          <Button type="submit" variant="secondary" aria-label="Search">
            <Search className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>

        {searchRes ? (
          <div className="space-y-2 rounded-2xl border border-primary/30 bg-primary-soft/30 p-3 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-bold text-foreground">Search Results</p>
              <button type="button" onClick={() => setSearchRes(null)} className="text-primary underline">
                Clear
              </button>
            </div>
            <p className="text-muted-foreground">
              Tenants: {searchRes.tenants?.length || 0} · Tickets: {searchRes.tickets?.length || 0} · Claims: {searchRes.claims?.length || 0} · Leave Notices: {searchRes.leaveNotices?.length || 0}
            </p>
            {searchRes.tenants?.map((t) => (
              <div key={t._id} className="rounded-lg bg-surface px-3 py-1.5">
                <strong>{t.name}</strong> · Room {t.roomNumber}/{t.bedNumber} · {t.phone}
              </div>
            ))}
          </div>
        ) : null}

        <HorizontalChipRail ariaLabel="Operations tabs" options={tabs} value={activeTab} onChange={setActiveTab} />

        {loading ? (
          <FeedSkeleton count={3} />
        ) : activeTab === "pnl" && isOwner ? (
          <div className="space-y-3">
            <MonthStepper value={billingMonth} onChange={setBillingMonth} />
            {pnl.totals ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-2xl border border-border bg-surface p-3">
                  <p className="text-[11px] text-muted-foreground">Total Income</p>
                  <p className="tabular-nums text-base font-bold text-success">{formatINR(pnl.totals.totalIncomePaise)}</p>
                </div>
                <div className="rounded-2xl border border-border bg-surface p-3">
                  <p className="text-[11px] text-muted-foreground">Total Outflow</p>
                  <p className="tabular-nums text-base font-bold text-danger">{formatINR(pnl.totals.totalOutflowPaise)}</p>
                </div>
                <div className="rounded-2xl border border-border bg-surface p-3">
                  <p className="text-[11px] text-muted-foreground">Net Profit</p>
                  <p className={`tabular-nums text-base font-bold ${pnl.totals.netProfitPaise >= 0 ? "text-success" : "text-danger"}`}>
                    {formatINR(pnl.totals.netProfitPaise)}
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface p-3">
                  <p className="text-[11px] text-muted-foreground">Salaries</p>
                  <p className="tabular-nums text-base font-bold">{formatINR(pnl.totals.salariesPaise)}</p>
                </div>
              </div>
            ) : null}
            {pnl.rows.length === 0 ? (
              <EmptyState icon={TrendingUp} title="No buildings found" description="Create a building to view P&L." />
            ) : (
              <div className="space-y-2">
                {pnl.rows.map((r) => (
                  <div key={r.buildingId} className="space-y-1.5 rounded-2xl border border-border bg-surface p-4 text-xs shadow-sm">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-foreground">{r.buildingName}</p>
                      <span className="font-bold text-muted-foreground">{r.occupancyPct}% occ ({r.occupiedBeds}/{r.totalBeds})</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-muted-foreground">
                      <span>Rent: {formatINR(r.rentPaise)}</span>
                      <span>AC: {formatINR(r.acPaise)}</span>
                      <span>Utility: -{formatINR(r.utilityPaise)}</span>
                      <span>Exp: -{formatINR(r.expensesPaise)}</span>
                      <span>Sal: -{formatINR(r.salariesPaise)}</span>
                    </div>
                    <p className={`tabular-nums text-sm font-bold ${r.netProfitPaise >= 0 ? "text-success" : "text-danger"}`}>
                      Net: {formatINR(r.netProfitPaise)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === "leads" ? (
          <div className="space-y-3">
            <Button size="sm" onClick={() => setLeadSheet(true)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Enquiry
            </Button>
            {leads.length === 0 ? (
              <EmptyState icon={UserPlus} title="No enquiries yet" description="Track walk-in or phone leads before bed reservation." />
            ) : (
              <div className="space-y-2">
                {leads.map((l) => (
                  <div key={l._id} className="space-y-2 rounded-2xl border border-border bg-surface p-4 text-xs shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-foreground">{l.name}</p>
                        <p className="text-muted-foreground">{l.phone} · {l.preferredRoomType}</p>
                      </div>
                      <StatusPill status={l.status} />
                    </div>
                    {l.notes ? <p className="text-muted-foreground">{l.notes}</p> : null}
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={buildWhatsappUrl(l.phone, `Hi ${l.name}, thanks for enquiring about Warden PG! Let us know when you'd like to visit.`)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-success-soft px-3 font-bold text-success"
                      >
                        <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        WhatsApp
                      </a>
                      {l.status !== "CONVERTED" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            await apiFetch(`/api/leads/${l._id}`, { method: "PATCH", body: { status: "CONVERTED" } });
                            loadTab();
                          }}
                        >
                          Mark Converted
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === "assets" ? (
          <div className="space-y-3">
            <Button size="sm" onClick={() => setAssetSheet(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Schedule
            </Button>
            {assets.length === 0 ? (
              <EmptyState icon={Wrench} title="No maintenance schedules" description="Track AC service, RO filters, tank cleaning, and Wi-Fi renewals." />
            ) : (
              <div className="space-y-2">
                {assets.map((a) => (
                  <div key={a._id} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-xs shadow-sm">
                    <div>
                      <p className="text-sm font-bold text-foreground">{a.title}</p>
                      <p className="text-muted-foreground">
                        {a.category.replace(/_/g, " ")} · Next due: <strong>{formatDateDDMMMYYYY(a.nextDueAt)}</strong>
                        {a.vendorName ? ` · ${a.vendorName}` : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={async () => {
                        await apiFetch(`/api/assets/${a._id}`, { method: "PATCH", body: { markServiced: true } });
                        showToast("Marked serviced & next due date updated");
                        loadTab();
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Serviced
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === "salaries" && isOwner ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MonthStepper value={billingMonth} onChange={setBillingMonth} />
              <Button size="sm" onClick={() => setSalarySheet(true)} disabled={salaries.staffList.length === 0}>
                <Wallet className="h-4 w-4" aria-hidden="true" />
                Record Salary
              </Button>
            </div>
            <p className="text-xs font-semibold text-muted-foreground">
              Total Paid This Month: <span className="text-foreground">{formatINR(salaries.totalPaise)}</span>
            </p>
            {salaries.payments.length === 0 ? (
              <EmptyState icon={Wallet} title="No salary payments" description="Record cook, housekeeping, security, or warden salaries." />
            ) : (
              <div className="space-y-2">
                {salaries.payments.map((p) => (
                  <div key={p._id} className="flex items-center justify-between rounded-2xl border border-border bg-surface p-3.5 text-xs">
                    <div>
                      <p className="font-bold text-foreground">{p.staffName} ({p.staffRole})</p>
                      <p className="text-muted-foreground">{p.type} · {p.paymentMode} · {formatDateDDMMMYYYY(p.paidAt)}</p>
                    </div>
                    <span className="tabular-nums text-sm font-bold">{formatINR(p.amountPaise)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeTab === "visitors" ? (
          <div className="space-y-3">
            <Button size="sm" onClick={() => setVisitorSheet(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log Visitor / Entry
            </Button>
            {visitors.length === 0 ? (
              <EmptyState icon={ClipboardList} title="No visitor logs" description="Track guests, late entries, and overnight leaves." />
            ) : (
              <div className="space-y-2">
                {visitors.map((v) => (
                  <div key={v._id} className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
                    <div>
                      <p className="font-bold text-foreground">
                        {v.kind.replace(/_/g, " ")} — {v.visitorName || v.tenantName || "Entry"}
                      </p>
                      <p className="text-muted-foreground">
                        Room {v.roomNumber || "-"} · {v.purpose || "—"}
                      </p>
                    </div>
                    {v.status === "OPEN" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await apiFetch(`/api/visitors/${v._id}`, { method: "PATCH", body: { status: "CLOSED" } });
                          loadTab();
                        }}
                      >
                        Close
                      </Button>
                    ) : (
                      <StatusPill status={v.status} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {messStats ? (
              <div className="grid grid-cols-3 gap-2.5">
                {["BREAKFAST", "LUNCH", "DINNER"].map((m) => (
                  <div key={m} className="rounded-2xl border border-border bg-surface p-3 text-center">
                    <p className="text-[11px] font-bold text-muted-foreground">{m}</p>
                    <p className="mt-1 tabular-nums text-xl font-bold text-foreground">{messStats.expectedCounts?.[m] ?? 0}</p>
                    <p className="text-[10px] text-muted-foreground">{messStats.skippedCounts?.[m] ?? 0} skipping</p>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={Utensils} title="No mess data yet" description="Tenants can toggle daily meal skips under Tenant → Mess." />
            )}
          </div>
        )}

        {/* Add Lead Sheet */}
        <BottomSheet open={leadSheet} onClose={() => setLeadSheet(false)} title="Add Walk-In Enquiry">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/leads", { method: "POST", body: leadForm });
              setLeadSheet(false);
              setLeadForm({ name: "", phone: "", preferredRoomType: "AC", notes: "" });
              showToast("Enquiry saved");
              loadTab();
            }}
          >
            <InputField id="ld-name" label="Name" placeholder="Prospective tenant name" required value={leadForm.name} onValueChange={(v) => setLeadForm({ ...leadForm, name: v })} />
            <InputField id="ld-phone" label="Phone" placeholder="10-digit mobile number" required value={leadForm.phone} onValueChange={(v) => setLeadForm({ ...leadForm, phone: v })} />
            <SelectField
              id="ld-type"
              label="Room Preference"
              value={leadForm.preferredRoomType}
              onValueChange={(v) => setLeadForm({ ...leadForm, preferredRoomType: v })}
              items={[
                { value: "AC", label: "AC" },
                { value: "NON_AC", label: "Non-AC" },
                { value: "ANY", label: "Any" },
              ]}
            />
            <InputField id="ld-notes" label="Notes" placeholder="e.g. Looking to join next month, AC twin" value={leadForm.notes} onValueChange={(v) => setLeadForm({ ...leadForm, notes: v })} />
            <SheetFooterBar>
              <Button type="submit" className="w-full">Save Enquiry</Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Add Asset Sheet */}
        <BottomSheet open={assetSheet} onClose={() => setAssetSheet(false)} title="Add Maintenance Schedule">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/assets", { method: "POST", body: assetForm });
              setAssetSheet(false);
              showToast("Schedule added");
              loadTab();
            }}
          >
            <InputField id="as-title" label="Title" required placeholder="e.g., Floor 1 AC Servicing" value={assetForm.title} onValueChange={(v) => setAssetForm({ ...assetForm, title: v })} />
            <InputField id="as-due" type="date" label="Next Due Date" required value={assetForm.nextDueDate} onValueChange={(v) => setAssetForm({ ...assetForm, nextDueDate: v })} />
            <NumberField id="as-int" label="Repeat Every (Days)" placeholder="e.g. 90" min={7} value={assetForm.intervalDays} onChange={(e) => setAssetForm({ ...assetForm, intervalDays: e.target.value })} />
            <InputField id="as-ven" label="Vendor Name (optional)" placeholder="e.g. CoolTech AC Services" value={assetForm.vendorName} onValueChange={(v) => setAssetForm({ ...assetForm, vendorName: v })} />
            <SheetFooterBar>
              <Button type="submit" className="w-full">Save Schedule</Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Record Salary Sheet */}
        <BottomSheet open={salarySheet} onClose={() => setSalarySheet(false)} title="Record Staff Salary">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/staff/salaries", {
                method: "POST",
                body: { ...salaryForm, billingMonth, amountRupees: Number(salaryForm.amountRupees) },
              });
              setSalarySheet(false);
              showToast("Salary recorded in ledger");
              loadTab();
            }}
          >
            <SelectField
              id="sal-staff"
              label="Staff Member"
              value={salaryForm.staffId}
              onValueChange={(v) => setSalaryForm({ ...salaryForm, staffId: v })}
              items={salaries.staffList.map((s) => ({ value: s._id, label: `${s.name} (${s.role})` }))}
            />
            <NumberField id="sal-amt" label="Amount (₹)" placeholder="e.g. 12000" min={1} required value={salaryForm.amountRupees} onChange={(e) => setSalaryForm({ ...salaryForm, amountRupees: e.target.value })} />
            <SelectField
              id="sal-mode"
              label="Mode"
              value={salaryForm.paymentMode}
              onValueChange={(v) => setSalaryForm({ ...salaryForm, paymentMode: v })}
              items={[
                { value: "CASH", label: "Cash" },
                { value: "UPI", label: "UPI" },
                { value: "BANK_TRANSFER", label: "Bank Transfer" },
              ]}
            />
            <SheetFooterBar>
              <Button type="submit" className="w-full">Save Salary</Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>

        {/* Log Visitor Sheet */}
        <BottomSheet open={visitorSheet} onClose={() => setVisitorSheet(false)} title="Log Visitor / Entry">
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch("/api/visitors", { method: "POST", body: visitorForm });
              setVisitorSheet(false);
              setVisitorForm({ kind: "VISITOR", visitorName: "", visitorPhone: "", roomNumber: "", purpose: "" });
              showToast("Entry logged");
              loadTab();
            }}
          >
            <SelectField
              id="vis-kind"
              label="Type"
              value={visitorForm.kind}
              onValueChange={(v) => setVisitorForm({ ...visitorForm, kind: v })}
              items={[
                { value: "VISITOR", label: "Visitor" },
                { value: "LATE_ENTRY", label: "Late Entry" },
                { value: "OVERNIGHT_LEAVE", label: "Overnight Leave" },
              ]}
            />
            <InputField id="vis-name" label="Visitor / Name" placeholder="Full name of visitor" value={visitorForm.visitorName} onValueChange={(v) => setVisitorForm({ ...visitorForm, visitorName: v })} />
            <InputField id="vis-room" label="Room Number" placeholder="e.g. 101" value={visitorForm.roomNumber} onValueChange={(v) => setVisitorForm({ ...visitorForm, roomNumber: v })} />
            <InputField id="vis-purp" label="Purpose / Note" placeholder="e.g. Parent visit / parcel pickup" value={visitorForm.purpose} onValueChange={(v) => setVisitorForm({ ...visitorForm, purpose: v })} />
            <SheetFooterBar>
              <Button type="submit" className="w-full">Save Entry</Button>
            </SheetFooterBar>
          </form>
        </BottomSheet>
      </div>
    </PullToRefresh>
  );
}
