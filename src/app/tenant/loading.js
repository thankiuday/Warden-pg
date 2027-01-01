import { SkeletonCard } from "@/components/ui/Primitives.jsx";

export default function TenantLoading() {
  return (
    <div className="space-y-4">
      <SkeletonCard lines={3} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <SkeletonCard lines={1} />
        <SkeletonCard lines={1} />
        <SkeletonCard lines={1} />
        <SkeletonCard lines={1} />
      </div>
      <SkeletonCard lines={4} />
    </div>
  );
}
