export function PageLoadingSkeleton({
  title = "Loading...",
  cards = 4,
  variant,
}: {
  title?: string;
  cards?: number;
  variant?: "default" | "arena" | "list" | "dashboard" | "profile";
}) {
  const resolvedCards =
    variant === "arena" ? 2 : variant === "profile" ? 4 : variant === "list" ? 3 : cards;
  const resolvedTitle =
    title !== "Loading..."
      ? title
      : variant === "arena"
        ? "Loading Arena..."
        : variant === "profile"
          ? "Loading Profile Stats..."
          : variant === "list"
            ? "Loading Rankings..."
            : variant === "dashboard"
              ? "Loading Collections..."
              : title;

  // When rendered inside a page <Suspense> fallback (variant is set), skip the full-page navbar stub
  if (variant) {
    return (
      <div className="w-full min-w-0 max-w-full space-y-4">
        <div className="rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000]">
          <div className="flex items-center gap-3">
            <span className="inline-block h-5 w-24 animate-pulse rounded-[2px] border-2 border-black bg-[#FFE600]" />
            <span className="font-mono text-xs font-bold uppercase text-[#3F3F46]">
              {resolvedTitle}
            </span>
          </div>
          <div className="mt-3 h-3.5 w-3/4 animate-pulse rounded-[2px] bg-[#E9E3D8]" />
        </div>

        <div
          className={
            variant === "arena"
              ? "grid grid-cols-2 gap-3 sm:gap-5"
              : "grid grid-cols-1 gap-4 sm:grid-cols-2"
          }
        >
          {Array.from({ length: resolvedCards }, (_, idx) => (
            <div
              key={idx}
              className="rounded-[2px] border-[3px] border-black bg-white p-3.5 shadow-[4px_4px_0px_#000000]"
            >
              <div className="h-4 w-1/2 animate-pulse rounded-[2px] bg-[#E9E3D8]" />
              <div className="mt-3 h-28 w-full animate-pulse rounded-[2px] border-2 border-black bg-[#F4F0EA]" />
              <div className="mt-3 h-3.5 w-full animate-pulse rounded-[2px] bg-[#FFE600]/60" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh pb-20 md:pb-10">
      <div className="h-12 border-b-[3px] border-black bg-white md:h-14" />
      <main className="mx-auto max-w-6xl space-y-5 px-3 py-5 sm:px-6 sm:py-10">
        <div className="rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-6">
          <div className="flex items-center gap-3">
            <span className="inline-block h-6 w-28 animate-pulse rounded-[2px] border-2 border-black bg-[#FFE600]" />
            <span className="font-mono text-xs font-bold uppercase text-[#3F3F46]">
              {resolvedTitle}
            </span>
          </div>
          <div className="mt-3 h-4 w-3/4 animate-pulse rounded-[2px] bg-[#E9E3D8]" />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {Array.from({ length: resolvedCards }, (_, idx) => (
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
