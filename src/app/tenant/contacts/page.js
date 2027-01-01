"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, MessageCircle, PhoneCall, ShieldAlert, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { AppAccordion, EmptyState, ErrorState } from "@/components/ui/Primitives.jsx";
import {
  CopyChipButton,
  FeedSkeleton,
  GroupedList,
  GroupedListSection,
  PullToRefresh,
  StaffContactRow,
  WifiCredentialCard,
} from "@/components/ui/mobile";

export default function TenantContactsPage() {
  const { showToast } = useToast();
  const [contacts, setContacts] = useState([]);
  const [settings, setSettings] = useState(null);
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [sRes, cfgRes, meRes] = await Promise.all([
        apiFetch("/api/staff"),
        apiFetch("/api/settings"),
        apiFetch("/api/auth/me"),
      ]);
      setContacts(sRes.contacts || []);
      setSettings(cfgRes.settings || null);
      setMe(meRes.user || null);
    } catch (err) {
      setLoadError(err.message || "Could not load contacts.");
    } finally {
      setLoading(false);
    }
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

  const fullAddress = [settings?.address, settings?.city].filter(Boolean).join(", ");

  return (
    <PullToRefresh onRefresh={loadContacts}>
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader
          title="Staff Directory & House Info"
          description="Verified PG contacts, Wi-Fi credentials, and house rules."
        />

        {loading ? (
          <FeedSkeleton rows={4} withChips={false} />
        ) : loadError ? (
          <ErrorState title="Could not load contacts" message={loadError} onRetry={loadContacts} />
        ) : (
          <>
            {/* Airbnb-style Wi-Fi Credential Pass */}
            {settings && (settings.wifiSsid || settings.wifiPassword) && (
              <div id="house" className="scroll-mt-20">
                <WifiCredentialCard
                  ssid={settings.wifiSsid}
                  password={settings.wifiPassword}
                  onCopied={(msg) => showToast(msg)}
                />
              </div>
            )}

            {/* Grouped Staff Directory */}
            <section className="space-y-2">
              <h2 className="px-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Staff Directory
              </h2>
              {contacts.length === 0 ? (
                <EmptyState
                  icon={PhoneCall}
                  title="No staff contacts published yet"
                  description="Property Owner can add Warden, Cook, and Maintenance contacts."
                />
              ) : (
                <GroupedList>
                  {contacts.map((c) => {
                    const showCall = c.allowCall && c.callNumber;
                    const showWa = c.allowWhatsapp && (c.whatsappNumber || c.callNumber);
                    return (
                      <StaffContactRow
                        key={c._id}
                        name={c.name}
                        role={c.customTitle || c.role}
                        dutyHours={c.dutyHours}
                        phone={showCall ? c.callNumber : ""}
                        availability={c.status}
                        trailing={
                          <div className="flex shrink-0 items-center gap-1.5">
                            {showCall && (
                              <a
                                href={`tel:${c.callNumber}`}
                                aria-label={`Call ${c.name}`}
                                className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary"
                              >
                                <PhoneCall className="h-4 w-4" aria-hidden="true" />
                              </a>
                            )}
                            {showWa && (
                              <a
                                href={buildWhatsappHref(c.whatsappNumber || c.callNumber, c.name)}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`WhatsApp ${c.name}`}
                                className="tap-press flex h-10 w-10 items-center justify-center rounded-full bg-success-soft text-success"
                              >
                                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        }
                      />
                    );
                  })}
                </GroupedList>
              )}
            </section>

            {/* House Address & Emergency */}
            {settings && (
              <GroupedListSection title="Property & Safety">
                {settings.building && (
                  <div className="flex items-start gap-3 p-3.5 sm:p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-sm font-bold text-foreground">
                        {settings.building.name}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {fullAddress || "Property address not configured"}
                        {me?.roomNumber ? ` · Room ${me.roomNumber} Bed ${me.bedNumber || "-"}` : ""}
                      </p>
                    </div>
                    {fullAddress && (
                      <CopyChipButton
                        variant="icon"
                        text={fullAddress}
                        ariaLabel="Copy PG address"
                        onCopied={() => showToast("Address copied")}
                      />
                    )}
                  </div>
                )}

                <a
                  href="tel:112"
                  className="flex min-h-[58px] items-center gap-3 px-3.5 py-2.5 transition hover:bg-danger-soft/40 sm:px-4"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger-soft text-danger">
                    <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold text-danger">Emergency (112)</p>
                    <p className="text-xs text-muted-foreground">Police · Ambulance · Fire helpline</p>
                  </div>
                  <span className="rounded-full bg-danger-soft px-3 py-1 text-xs font-bold text-danger">
                    Call
                  </span>
                </a>
              </GroupedListSection>
            )}

            {/* House Rules (Collapsed by default so screen stays crisp) */}
            {settings?.houseRules?.length > 0 && (
              <AppAccordion
                items={[
                  {
                    value: "rules",
                    title: (
                      <span className="inline-flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span>
                          House Rules ({settings.noticePeriodDays}d notice)
                        </span>
                      </span>
                    ),
                    content: (
                      <ul className="list-disc space-y-1.5 pl-4 text-xs text-foreground">
                        {settings.houseRules.map((rule, i) => (
                          <li key={i}>{rule}</li>
                        ))}
                      </ul>
                    ),
                  },
                ]}
              />
            )}
          </>
        )}
      </div>
    </PullToRefresh>
  );
}
