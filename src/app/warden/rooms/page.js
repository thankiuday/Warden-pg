"use client";

import { OccupancyManager } from "@/components/features/OccupancyManager.jsx";

export default function WardenRoomsPage() {
  return (
    <div className="space-y-6">
      <OccupancyManager role="WARDEN" />
    </div>
  );
}
