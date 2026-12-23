import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";

export default function Loading() {
  return <PageLoadingSkeleton title="Loading Profile Stats..." cards={4} />;
}
