"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Alert, AlertDescription } from "@/components/keyframery/alert";
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MessageCircle,
  PhoneCall,
  Receipt,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { BottomSheet, Button, StatusPill } from "@/components/ui/Primitives.jsx";

const CLIENT_TIMEOUT_MS = 30_000;
const MAX_MESSAGE_LENGTH = 600;
const EMERGENCY_NUMBER = "112";

const SUGGESTED_QUESTIONS = [
  "What is my pending rent?",
  "Show my payment claims",
  "What is my security deposit status?",
  "Show Wi-Fi & house rules",
  "Call warden or staff",
  "How do I upload payment proof?",
];

function StaffContactsList({ contacts = [], urgent = false, emergencyNumber = EMERGENCY_NUMBER }) {
  return (
    <div
      className={`space-y-2.5 rounded-2xl border p-3.5 text-xs ${
        urgent
          ? "border-danger/40 bg-danger-soft/50"
          : "border-border bg-surface shadow-xs"
      }`}
    >
      {urgent && (
        <a
          href={`tel:${emergencyNumber}`}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-danger px-3.5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:opacity-95"
        >
          <PhoneCall className="h-4 w-4" aria-hidden="true" />
          Call Emergency {emergencyNumber}
        </a>
      )}

      {contacts.length > 0 ? (
        <div className="space-y-2">
          {contacts.map((c) => (
            <div
              key={c._id}
              className="rounded-xl border border-border bg-surface p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{c.name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {c.displayRole || c.role}
                    {c.dutyHours ? ` · ${c.dutyHours}` : ""}
                  </p>
                </div>
                {c.status && <StatusPill status={c.status} />}
              </div>
              <div className="mt-2 flex gap-2">
                {(c.callHref || c.callNumber) && (
                  <a
                    href={c.callHref || `tel:${c.callNumber}`}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    <PhoneCall className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Call
                  </a>
                )}
                {c.whatsappHref && (
                  <a
                    href={c.whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-success px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">
          {urgent
            ? `No staff contacts are loaded right now. Call ${emergencyNumber} if you are in danger.`
            : "No visible staff contacts found right now."}
        </p>
      )}
    </div>
  );
}

function HouseInfoCard({ card }) {
  const { showToast } = useToast();
  const [showWifiPass, setShowWifiPass] = useState(false);

  const copyValue = async (val, label) => {
    try {
      await navigator.clipboard.writeText(val);
      showToast(`${label} copied`);
    } catch {
      showToast("Copy unavailable on this browser", "info");
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
      <div className="flex items-center gap-2 font-display text-sm font-bold text-foreground">
        <Wifi className="h-4 w-4 text-primary" aria-hidden="true" />
        <span>{card.title || "House Info & Wi-Fi"}</span>
      </div>
      {card.buildingName && (
        <p className="text-muted-foreground">
          <strong className="text-foreground">{card.buildingName}</strong>
          {card.address ? ` · ${card.address}` : ""}
        </p>
      )}
      <div className="space-y-2 rounded-xl bg-background p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[11px] text-muted-foreground">Wi-Fi Name</span>
            <p className="truncate font-semibold text-foreground">{card.wifiSsid || "Ask Warden"}</p>
          </div>
          {card.wifiSsid && (
            <button
              type="button"
              onClick={() => copyValue(card.wifiSsid, "Wi-Fi name")}
              aria-label="Copy Wi-Fi name"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground hover:bg-muted"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
          <div className="min-w-0">
            <span className="text-[11px] text-muted-foreground">Wi-Fi Password</span>
            <p className="truncate font-semibold text-foreground">
              {card.wifiPassword ? (showWifiPass ? card.wifiPassword : "••••••••") : "Ask Warden"}
            </p>
          </div>
          {card.wifiPassword && (
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setShowWifiPass((v) => !v)}
                aria-label={showWifiPass ? "Hide Wi-Fi password" : "Show Wi-Fi password"}
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-foreground hover:bg-muted"
              >
                {showWifiPass ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => copyValue(card.wifiPassword, "Wi-Fi password")}
                aria-label="Copy Wi-Fi password"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-foreground hover:bg-muted"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
      {card.noticePeriodDays !== undefined && (
        <p className="text-muted-foreground">
          Notice period: <strong className="text-foreground">{card.noticePeriodDays} days</strong>
        </p>
      )}
      {Array.isArray(card.houseRules) && card.houseRules.length > 0 && (
        <ul className="list-disc space-y-1 pl-4 text-[11px] text-foreground">
          {card.houseRules.slice(0, 6).map((rule, i) => (
            <li key={i}>{rule}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function WardooCard({ card }) {
  if (!card) return null;

  if (card.type === "call_staff") {
    return (
      <StaffContactsList
        contacts={card.contacts || []}
        urgent={Boolean(card.urgent)}
        emergencyNumber={card.emergencyNumber || EMERGENCY_NUMBER}
      />
    );
  }

  if (card.type === "dues") {
    return (
      <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Total Outstanding
            </p>
            <p className="tabular-nums font-display text-xl font-bold text-foreground">
              {card.totalOutstandingFormatted}
            </p>
          </div>
          <StatusPill status={card.overallStatus || "ACTIVE"} />
        </div>
        {card.pendingClaimsCount > 0 && (
          <p className="rounded-xl bg-warning-soft px-2.5 py-1.5 text-[11px] font-medium text-warning">
            {card.pendingClaimsCount} claim(s) pending verification ({card.pendingClaimsFormatted}).
          </p>
        )}
        {Array.isArray(card.cycles) && card.cycles.length > 0 && (
          <div className="divide-y divide-border rounded-xl bg-background px-2.5">
            {card.cycles.map((c) => (
              <div key={c._id} className="space-y-0.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular-nums font-semibold text-foreground">{c.billingMonth}</span>
                  <span className="tabular-nums font-bold text-foreground">
                    Due {c.outstandingFormatted}
                  </span>
                </div>
                <p className="tabular-nums text-[11px] text-muted-foreground">
                  {c.cycleRange} · Due by {c.dueDate}
                </p>
              </div>
            ))}
          </div>
        )}
        {card.action?.href && (
          <Link
            href={card.action.href}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            {card.action.label}
          </Link>
        )}
      </div>
    );
  }

  if (card.type === "claims") {
    return (
      <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <p className="font-display text-sm font-bold text-foreground">{card.title}</p>
        {card.claims?.length ? (
          <div className="space-y-2">
            {card.claims.map((c) => (
              <div key={c._id} className="space-y-1 rounded-xl bg-background p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="tabular-nums text-sm font-bold text-foreground">
                    {c.amountFormatted}
                  </span>
                  <StatusPill status={c.status} />
                </div>
                <p className="tabular-nums text-[11px] text-muted-foreground">
                  {c.paidTo} QR · {c.billingMonth} · {c.submittedDate}
                </p>
                {c.utrNumber && (
                  <p className="tabular-nums text-[11px] text-muted-foreground">
                    UTR: <strong className="text-foreground">{c.utrNumber}</strong>
                  </p>
                )}
                {c.rejectionReason && (
                  <p className="rounded-lg bg-danger-soft px-2 py-1 text-[11px] text-danger">
                    {c.rejectionReason}
                  </p>
                )}
                {c.receiptHref && (
                  <a
                    href={c.receiptHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-success hover:underline"
                  >
                    <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                    Open Receipt
                  </a>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No matching payment claims found.</p>
        )}
        {card.action?.href && (
          <Link
            href={card.action.href}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            {card.action.label}
          </Link>
        )}
      </div>
    );
  }

  if (card.type === "deposit") {
    return (
      <div className="space-y-2.5 rounded-2xl border border-success/25 bg-surface p-3.5 text-xs shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-success" aria-hidden="true" />
            <span className="font-display text-sm font-bold text-foreground">Security Deposit</span>
          </div>
          <StatusPill status={card.status} />
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-background p-2.5">
          <div>
            <span className="text-[11px] text-muted-foreground">Agreed</span>
            <p className="tabular-nums font-bold text-foreground">{card.agreedFormatted}</p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Currently Held</span>
            <p className="tabular-nums font-bold text-success">{card.netHeldFormatted}</p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Refunded</span>
            <p className="tabular-nums font-semibold text-foreground">{card.refundedFormatted}</p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Retained</span>
            <p className="tabular-nums font-semibold text-foreground">{card.retainedFormatted}</p>
          </div>
        </div>
        {card.refundPendingFormatted && (
          <p className="rounded-xl bg-warning-soft px-2.5 py-1.5 text-[11px] font-medium text-warning">
            Refund pending payout: <strong className="tabular-nums">{card.refundPendingFormatted}</strong>
          </p>
        )}
        {(card.paymentMode || card.collectedDate || card.paymentRef) && (
          <p className="tabular-nums text-[11px] text-muted-foreground">
            {[card.paymentMode && `Mode: ${card.paymentMode}`, card.receivedBy && `By: ${card.receivedBy}`, card.collectedDate, card.paymentRef && `Ref: ${card.paymentRef}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {card.terms && (
          <p className="text-[11px] text-muted-foreground">
            <strong className="text-foreground">Terms:</strong> {card.terms}
          </p>
        )}
        {card.action?.href && (
          <Link
            href={card.action.href}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            {card.action.label}
          </Link>
        )}
      </div>
    );
  }

  if (card.type === "stay") {
    return (
      <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-display text-sm font-bold text-foreground">{card.buildingName}</p>
            <p className="tabular-nums text-muted-foreground">
              Room {card.roomNumber} · Bed {card.bedNumber}
              {card.roomType ? ` · ${card.roomType === "AC" ? "AC" : "Non-AC"}` : ""}
              {card.sharingType ? ` · ${card.sharingType}` : ""}
            </p>
          </div>
          <StatusPill status={card.kycStatus} label={`KYC: ${card.kycStatus}`} />
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-background p-2.5">
          <div>
            <span className="text-[11px] text-muted-foreground">Monthly Rent</span>
            <p className="tabular-nums font-bold text-foreground">{card.monthlyRentFormatted}</p>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground">Joined</span>
            <p className="tabular-nums font-semibold text-foreground">{card.joiningDate}</p>
          </div>
        </div>
        {card.action?.href && (
          <Link
            href={card.action.href}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            {card.action.label}
          </Link>
        )}
      </div>
    );
  }

  if (card.type === "links") {
    return (
      <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <p className="font-display text-sm font-bold text-foreground">{card.title}</p>
        <div className="grid gap-1.5">
          {(card.statementLinks || []).map((l) =>
            l.href.startsWith("/api/") ? (
              <a
                key={l.href}
                href={l.href}
                target={l.external ? "_blank" : undefined}
                rel={l.external ? "noopener noreferrer" : undefined}
                className="flex min-h-[44px] items-center justify-between rounded-xl border border-border bg-background px-3 py-2 font-semibold text-primary hover:bg-primary-soft"
              >
                <span>{l.label}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <Link
                key={l.href}
                href={l.href}
                className="flex min-h-[44px] items-center justify-between rounded-xl border border-border bg-background px-3 py-2 font-semibold text-primary hover:bg-primary-soft"
              >
                <span>{l.label}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )
          )}
        </div>
        {Array.isArray(card.receipts) && card.receipts.length > 0 && (
          <div className="space-y-1.5 border-t border-border pt-2">
            <p className="text-[11px] font-semibold text-muted-foreground">Approved Rent Receipts</p>
            {card.receipts.map((r) => (
              <a
                key={r._id}
                href={r.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] items-center justify-between rounded-xl bg-success-soft/60 px-3 py-2 font-semibold text-success hover:bg-success-soft"
              >
                <span className="tabular-nums truncate">{r.label}</span>
                <Receipt className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (card.type === "tickets") {
    return (
      <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <p className="font-display text-sm font-bold text-foreground">{card.title}</p>
        {card.tickets?.length ? (
          <div className="space-y-2">
            {card.tickets.map((t) => (
              <div key={t._id} className="space-y-1 rounded-xl bg-background p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="tabular-nums text-[11px] font-bold text-muted-foreground">
                    {t.ticketCode}
                  </span>
                  <StatusPill status={t.status} />
                </div>
                <p className="font-semibold text-foreground">{t.subject}</p>
                {t.isPrivateToOwner && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary">
                    <Lock className="h-3 w-3" aria-hidden="true" /> Owner Only
                  </span>
                )}
                {t.staffReply && (
                  <p className="rounded-lg bg-primary-soft/60 px-2 py-1 text-[11px] text-foreground">
                    <strong className="text-primary">Reply:</strong> {t.staffReply}
                  </p>
                )}
                {t.canReopen48h && (
                  <p className="text-[11px] font-medium text-warning">
                    Eligible to reopen within 48 hours of resolution.
                  </p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">No matching tickets found.</p>
        )}
        {card.action?.href && (
          <Link
            href={card.action.href}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted"
          >
            {card.action.label}
          </Link>
        )}
      </div>
    );
  }

  if (card.type === "notices") {
    return (
      <div className="space-y-2 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <p className="font-display text-sm font-bold text-foreground">{card.title}</p>
        {card.notices?.length ? (
          card.notices.map((n) => (
            <div key={n._id} className="space-y-1 rounded-xl bg-background p-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-foreground">{n.title}</p>
                <StatusPill status={n.priority} />
              </div>
              <p className="whitespace-pre-wrap text-[11px] text-muted-foreground">{n.message}</p>
              <p className="tabular-nums text-[10px] text-muted-foreground">
                Posted {n.postedDate}
                {n.expiresDate ? ` · Expires ${n.expiresDate}` : ""}
              </p>
            </div>
          ))
        ) : (
          <p className="text-muted-foreground">No active notices right now.</p>
        )}
      </div>
    );
  }

  if (card.type === "house_info") {
    return <HouseInfoCard card={card} />;
  }

  if (card.type === "help") {
    return (
      <div className="space-y-2 rounded-2xl border border-border bg-surface p-3.5 text-xs shadow-xs">
        <p className="font-display text-sm font-bold text-foreground">{card.title}</p>
        <div className="grid gap-1.5">
          {(card.links || []).map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="flex min-h-[44px] items-center justify-between rounded-xl border border-border bg-background px-3 py-2 font-semibold text-primary hover:bg-primary-soft"
            >
              <span>{l.label}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return null;
}

export function WardooAiSheet({ open, onClose }) {
  const { isOnline } = useToast();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState(null); // { message, lastPrompt }
  const [remainingToday, setRemainingToday] = useState(null);
  const [cachedContacts, setCachedContacts] = useState([]);
  const bottomRef = useRef(null);

  // Quietly load staff contacts into memory ONLY (never localStorage/sessionStorage)
  // so offline mode can display 112 + staff contacts without linking to an uncached page.
  useEffect(() => {
    if (!open || !isOnline || cachedContacts.length > 0) return;
    apiFetch("/api/staff")
      .then((res) => {
        const list = (res?.contacts || []).map((c) => ({
          _id: c._id,
          name: c.name,
          role: c.role,
          displayRole: c.customTitle || c.role,
          status: c.status,
          dutyHours: c.dutyHours || "",
          callNumber: c.allowCall && c.callNumber ? c.callNumber : "",
          callHref: c.allowCall && c.callNumber ? `tel:${c.callNumber}` : "",
          whatsappHref: "",
        }));
        setCachedContacts(list);
      })
      .catch(() => {});
  }, [open, isOnline, cachedContacts.length]);

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading, open]);

  const sendMessage = async (rawText) => {
    const text = String(rawText || "").trim();
    if (!text || loading) return;
    if (!isOnline) return;
    if (text.length > MAX_MESSAGE_LENGTH) {
      setErrorState({
        message: `Please keep your message under ${MAX_MESSAGE_LENGTH} characters.`,
        lastPrompt: "",
      });
      return;
    }

    setErrorState(null);
    const historyPayload = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
      cards: [],
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const data = await apiFetch("/api/assistant/chat", {
        method: "POST",
        timeoutMs: CLIENT_TIMEOUT_MS,
        body: { message: text, history: historyPayload },
      });

      const assistantMsg = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: String(data?.reply || ""),
        cards: Array.isArray(data?.cards) ? data.cards : [],
        urgent: Boolean(data?.urgent),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (typeof data?.remainingToday === "number") {
        setRemainingToday(data.remainingToday);
      }

      // Refresh in-memory staff cache whenever server sends a call_staff card
      const staffCard = assistantMsg.cards.find((c) => c.type === "call_staff");
      if (staffCard?.contacts?.length) {
        setCachedContacts(staffCard.contacts);
      }
    } catch (err) {
      setErrorState({
        message: err?.message || "Wardoo AI could not respond right now. Please try again.",
        lastPrompt: text,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([]);
    setErrorState(null);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Wardoo AI"
      subtitle="Your tenant assistant · English, Hindi, Gujarati & Hinglish"
    >
      <div className="flex max-h-[70vh] flex-col gap-3">
        {/* Third-party AI disclosure + quota/clear */}
        <div className="space-y-2">
          <div className="rounded-xl border border-primary/15 bg-primary-soft/60 px-3 py-2 text-[11px] leading-relaxed text-foreground">
            Messages are processed by a third-party AI service (OpenRouter) with zero data retention requested. Do not share PINs, passwords, or ID numbers.
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
            <span>
              {remainingToday !== null
                ? `${remainingToday} messages left today`
                : "Chat history clears when you leave or reload."}
            </span>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Offline Banner + 112 & In-Memory Staff Contacts (no uncached link) */}
        {!isOnline && (
          <div className="space-y-2.5">
            <Alert variant="destructive">
              <WifiOff className="h-4 w-4" aria-hidden="true" />
              <AlertDescription className="text-xs">
                You are offline. Wardoo AI needs internet access. For urgent help, call{" "}
                <strong>{EMERGENCY_NUMBER}</strong> or a staff contact below.
              </AlertDescription>
            </Alert>
            <StaffContactsList
              contacts={cachedContacts}
              urgent
              emergencyNumber={EMERGENCY_NUMBER}
            />
          </div>
        )}

        {/* Messages Area */}
        <div className="min-h-[160px] flex-1 space-y-3 overflow-y-auto pr-1">
          {messages.length === 0 ? (
            <div className="space-y-2.5 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Try asking Wardoo AI</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={!isOnline || loading}
                    onClick={() => sendMessage(q)}
                    className="flex min-h-[44px] items-center rounded-xl border border-border bg-surface px-3 py-2 text-left text-xs font-medium text-foreground transition hover:border-primary/40 hover:bg-primary-soft/50 disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.role === "user";
              const urgentCallCardFirst =
                !isUser && m.urgent ? m.cards.filter((c) => c.type === "call_staff") : [];
              const otherCards =
                !isUser && m.urgent ? m.cards.filter((c) => c.type !== "call_staff") : m.cards;

              return (
                <div
                  key={m.id}
                  className={`flex flex-col gap-2 ${isUser ? "items-end" : "items-start"}`}
                >
                  {urgentCallCardFirst.map((card, idx) => (
                    <div key={`${m.id}-u-${idx}`} className="w-full">
                      <WardooCard card={card} />
                    </div>
                  ))}
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      isUser
                        ? "bg-primary text-primary-foreground"
                        : m.urgent
                          ? "border border-danger/30 bg-danger-soft/40 text-foreground"
                          : "border border-border bg-background text-foreground"
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  </div>
                  {otherCards?.length > 0 && (
                    <div className="w-full space-y-2">
                      {otherCards.map((card, idx) => (
                        <WardooCard key={`${m.id}-c-${idx}`} card={card} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {loading && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-xs font-medium text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
              <span>Wardoo AI is checking…</span>
            </div>
          )}

          {errorState && (
            <div className="space-y-2 rounded-2xl border border-danger/30 bg-danger-soft/50 p-3 text-xs text-danger">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p className="leading-relaxed">{errorState.message}</p>
              </div>
              {errorState.lastPrompt && isOnline && (
                <Button
                  variant="secondary"
                  className="w-full text-xs"
                  onClick={() => {
                    const retryPrompt = errorState.lastPrompt;
                    setMessages((prev) => prev.slice(0, -1));
                    sendMessage(retryPrompt);
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </Button>
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-end gap-2 border-t border-border pt-3"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="wardoo-ai-input" className="sr-only">
              Ask Wardoo AI
            </label>
            <textarea
              id="wardoo-ai-input"
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
              disabled={!isOnline || loading}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage(input);
                }
              }}
              placeholder={
                isOnline ? "Ask about rent, deposit, Wi-Fi, tickets…" : "Reconnect to chat with Wardoo AI"
              }
              className="min-h-[44px] w-full resize-none rounded-xl border border-input bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
            />
          </div>
          <Button
            type="submit"
            disabled={!isOnline || loading || !input.trim()}
            aria-label="Send message to Wardoo AI"
            className="h-11 w-11 shrink-0 rounded-xl px-0"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
      </div>
    </BottomSheet>
  );
}
