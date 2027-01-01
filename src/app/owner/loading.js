import { SkeletonCard } from "@/components/ui/Primitives.jsx";

export default function OwnerLoading() {
  return (
    <div className="space-y-4">
      <SkeletonCard lines={2} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SkeletonCard lines={2} />
        <SkeletonCard lines={2} />
        <SkeletonCard lines={2} />
        <SkeletonCard lines={2} />
      </div>
      <SkeletonCard lines={5} />
    </div>
  );
}
