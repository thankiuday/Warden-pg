"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Copy, MessageCircle, PhoneCall, ShieldCheck, Wifi } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import {
  AppAccordion,
  AppAvatar,
  Card,
  EmptyState,
  ErrorState,
  PasswordField,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/Primitives.jsx";

export default function TenantContactsPage() {
  const { showToast } = useToast();
  const [contacts, setContacts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const loadContacts = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    Promise.all([apiFetch("/api/staff"), apiFetch("/api/settings"), apiFetch("/api/auth/me")])
      .then(([sRes, cfgRes, meRes]) => {
        setContacts(sRes.contacts || []);
        setSettings(cfgRes.settings || null);
        setMe(meRes.user || null);
      })
      .catch((err) => setLoadError(err.message || "Could not load contacts."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const buildWhatsappHref = (num, staffName) => {
    const clean = String(num || "").replace(/\D/g, "");
    const e164 = clean.length === 10 ? `91${clean}` : clean;
    const msg = encodeURIComponent(
      `Hi ${staffName}, this is ${me?.name || "a resident"} (Room ${me?.roomNumber || "-"}, Bed ${me?.bedNumber || "-"}) from ${settings?.pgName || "Warden PG"}.`
    );
    return `https://wa.me/${e164}?text=${msg}`;
  };

  return (
    <>
      <div className="space-y-6">
        <PageHeader
          title="Staff Directory & House Info"
          description="Verified PG contacts, Wi-Fi credentials, and house rules."
        />

        {loading ? (
          <SkeletonCard lines={4} />
        ) : loadError ? (
          <ErrorState title="Could not load contacts" message={loadError} onRetry={loadContacts} />
        ) : (
          <>
            <section className="space-y-2.5">
              <h2 className="font-display text-sm font-bold text-foreground">Staff Contacts</h2>
              {contacts.length === 0 ? (
                <EmptyState
                  icon={PhoneCall}
                  title="No staff contacts published yet"
                  description="Property Owner can add Warden, Cook, and Maintenance contacts."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {contacts.map((c) => (
                    <Card key={c._id}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <AppAvatar name={c.name} sizeClass="h-10 w-10" />
                          <div>
                            <h3 className="font-display text-base font-bold text-foreground">
                              {c.name}
                            </h3>
                            <p className="text-xs font-medium text-muted-foreground">
                              {c.customTitle || c.role} · {c.dutyHours}
                            </p>
                          </div>
                        </div>
                        <StatusPill status={c.status} />
                      </div>
                      <div className="mt-3 flex gap-2">
                        {c.allowCall && c.callNumber && (
                          <a
                            href={`tel:${c.callNumber}`}
                            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted/60"
                          >
                            <PhoneCall className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            Call
                          </a>
                        )}
                        {c.allowWhatsapp && (c.whatsappNumber || c.callNumber) && (
                          <a
                            href={buildWhatsappHref(c.whatsappNumber || c.callNumber, c.name)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-success px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
                          >
                            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            WhatsApp
                          </a>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </section>

            {settings && (
              <section id="house" className="space-y-3">
                <h2 className="font-display text-sm font-bold text-foreground">
                  House Information
                </h2>

                {settings.building && (
                  <Card className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-foreground">
                        {settings.building.name}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {[settings.address, settings.city].filter(Boolean).join(", ") ||
                          "Property address not configured"}
                        {me?.roomNumber
                          ? ` · Room ${me.roomNumber} Bed ${me.bedNumber || "-"}`
                          : ""}
                      </p>
                    </div>
                  </Card>
                )}

                <Card>
                  <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <Wifi className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>Wi-Fi Access</span>
                  </div>
                  <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-background p-3">
                      <div className="min-w-0">
                        <span className="text-muted-foreground">Network Name (SSID)</span>
                        <p className="mt-1 truncate text-sm font-semibold text-foreground">
                          {settings.wifiSsid || "Ask Warden"}
                        </p>
                      </div>
                      {settings.wifiSsid && (
                        <button
                          type="button"
                          aria-label="Copy Wi-Fi network name"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(settings.wifiSsid);
                              showToast("Wi-Fi name copied");
                            } catch {
                              showToast(`Copy manually: ${settings.wifiSsid}`, "info");
                            }
                          }}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground hover:bg-muted"
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {settings.wifiPassword ? (
                      <div className="flex items-end gap-2">
                        <div className="min-w-0 flex-1">
                          <PasswordField
                            id="wifi-pass"
                            label="Wi-Fi Password"
                            value={settings.wifiPassword}
                            readOnly
                          />
                        </div>
                        <button
                          type="button"
                          aria-label="Copy Wi-Fi password"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(settings.wifiPassword);
                              showToast("Wi-Fi password copied");
                            } catch {
                              showToast("Copy unavailable on this browser", "info");
                            }
                          }}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground hover:bg-muted"
                        >
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-background p-3">
                        <span className="text-muted-foreground">Wi-Fi Password</span>
                        <p className="mt-1 text-sm font-semibold text-foreground">Ask Warden</p>
                      </div>
                    )}
                  </div>
                </Card>

                <AppAccordion
                  defaultValue={["rules"]}
                  items={[
                    {
                      value: "rules",
                      title: (
                        <span className="inline-flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                          <span>PG Rules &amp; Notice Policy ({settings.noticePeriodDays} days notice)</span>
                        </span>
                      ),
                      content: (
                        <ul className="list-disc space-y-1.5 pl-4 text-xs text-foreground">
                          {(settings.houseRules || []).map((rule, i) => (
                            <li key={i}>{rule}</li>
                          ))}
                        </ul>
                      ),
                    },
                  ]}
                />
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}
