export function PageLoadingSkeleton({
  title = "Loading...",
  cards = 4,
}: {
  title?: string;
  cards?: number;
}) {
  return (
    <div className="min-h-dvh pb-20 md:pb-10">
      <div className="h-12 border-b-[3px] border-black bg-white md:h-14" />
      <main className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-6 sm:py-10">
        <div className="rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-6">
          <div className="flex items-center gap-3">
            <span className="inline-block h-6 w-28 animate-pulse rounded-[2px] border-2 border-black bg-[#FFE600]" />
            <span className="font-mono text-xs font-bold uppercase text-[#3F3F46]">{title}</span>
          </div>
          <div className="mt-3 h-4 w-3/4 animate-pulse rounded-[2px] bg-[#E9E3D8]" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: cards }, (_, idx) => (
            <div
              key={idx}
              className="rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000]"
            >
              <div className="h-5 w-1/2 animate-pulse rounded-[2px] bg-[#E9E3D8]" />
              <div className="mt-3 h-24 w-full animate-pulse rounded-[2px] border-2 border-black bg-[#F4F0EA]" />
              <div className="mt-3 h-4 w-full animate-pulse rounded-[2px] bg-[#FFE600]/60" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
