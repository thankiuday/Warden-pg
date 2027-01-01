"use client";

import { useCallback, useEffect, useState } from "react";
import { Utensils } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { apiFetch } from "@/components/ui/ApiClient.js";
import { useToast } from "@/components/ui/ClientProviders.jsx";
import { Button } from "@/components/ui/Primitives.jsx";
import { FeedSkeleton, PullToRefresh } from "@/components/ui/mobile";

export default function TenantMessPage() {
  const { showToast } = useToast();
  const [menu, setMenu] = useState(null);
  const [dateKey, setDateKey] = useState("");
  const [skips, setSkips] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, sRes] = await Promise.all([
        apiFetch("/api/mess/menu"),
        apiFetch("/api/mess/skips"),
      ]);
      setMenu(mRes.menu);
      setDateKey(sRes.dateKey);
      setSkips(sRes.skips || []);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const isSkipped = (mealType) =>
    skips.some((s) => s.mealType === mealType && s.skipped);

  const toggleMeal = async (mealType) => {
    const next = !isSkipped(mealType);
    try {
      await apiFetch("/api/mess/skips", {
        method: "POST",
        body: { dateKey, mealType, skipped: next },
      });
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <PullToRefresh onRefresh={loadData}>
      <div className="space-y-4">
        <PageHeader
          title="Mess Menu & Meals"
          description="Toggle meals you're skipping today to help reduce food waste."
        />

        {loading ? (
          <FeedSkeleton count={3} />
        ) : (
          <>
            <div className="rounded-2xl border border-border bg-surface p-4 shadow-sm">
              <h2 className="text-sm font-bold text-foreground">Today&apos;s Attendance ({dateKey})</h2>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {["BREAKFAST", "LUNCH", "DINNER"].map((m) => {
                  const skipped = isSkipped(m);
                  return (
                    <Button
                      key={m}
                      size="sm"
                      variant={skipped ? "secondary" : "primary"}
                      onClick={() => toggleMeal(m)}
                      className="flex-col py-3"
                    >
                      <span className="text-xs">{m}</span>
                      <span className="text-[10px] opacity-80">{skipped ? "Skipping" : "Eating"}</span>
                    </Button>
                  );
                })}
              </div>
            </div>

            {menu?.days?.length ? (
              <div className="space-y-2">
                {menu.days.map((d) => (
                  <div key={d.day} className="rounded-2xl border border-border bg-surface p-3.5 text-xs">
                    <p className="font-bold text-foreground">{d.day}</p>
                    <p className="text-muted-foreground">
                      <Utensils className="mr-1 inline h-3 w-3" />
                      B: {d.breakfast || "—"} · L: {d.lunch || "—"} · D: {d.dinner || "—"}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
    </PullToRefresh>
  );
}
