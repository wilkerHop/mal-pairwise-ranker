import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";

export default function PublicProfileLoading() {
  return (
    <div className="min-h-screen w-full max-w-full">
      <div className="h-12 border-b-[3px] border-black bg-white md:h-14" />
      <main className="mx-auto w-full max-w-6xl px-3 py-5 sm:px-6 sm:py-10">
        <PageLoadingSkeleton variant="profile" />
      </main>
    </div>
  );
}
