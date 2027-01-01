import { SkeletonCard } from "@/components/ui/Primitives.jsx";

export default function WardenLoading() {
  return (
    <div className="space-y-4">
      <SkeletonCard lines={2} />
      <SkeletonCard lines={4} />
      <SkeletonCard lines={4} />
    </div>
  );
}
