import Link from "next/link";
import { ArrowRight, Swords, UserX } from "lucide-react";
import { ThemeToggleButton } from "@/components/layout/theme-toggle-button";
import { Button } from "@/components/ui/button";

export default function PublicProfileNotFound() {
  return (
    <div className="min-h-screen w-full max-w-full">
      <header className="sticky top-0 z-30 border-b-[3px] border-black bg-white">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6 md:h-14">
          <Link
            href="/"
            className="flex min-w-0 shrink-0 items-center gap-2 text-black transition-transform duration-100 hover:-translate-x-[1px] hover:-translate-y-[1px]"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000] md:h-8 md:w-8">
              <Swords className="h-3.5 w-3.5 md:h-4 md:w-4" />
            </span>
            <span className="font-display text-xs uppercase tracking-tight text-black md:text-sm">
              MAL Ranker
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggleButton />
            <Button asChild size="sm" className="h-7 px-2.5 text-[10px] md:h-8 md:px-3 md:text-xs">
              <a href="/api/auth/mal">
                <span>Connect to MAL</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </a>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-3 py-12 sm:px-6">
        <section
          data-testid="public-profile-not-found"
          className="rounded-[2px] border-[3px] border-black bg-white p-6 text-center shadow-[6px_6px_0px_#000000] sm:p-8"
        >
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[2px] border-2 border-black bg-[#FF2E93] text-white shadow-[3px_3px_0px_#000000]">
            <UserX className="h-6 w-6" />
          </span>
          <h1 className="mt-4 font-display text-xl uppercase text-black sm:text-2xl">
            Profile Not Found
          </h1>
          <p className="mt-2 font-mono text-xs font-bold text-[#3F3F46] sm:text-sm">
            No MAL Pairwise Ranker profile exists for this username.
          </p>
          <div className="mt-5 flex justify-center">
            <Button asChild size="sm">
              <Link href="/">Back to MAL Pairwise Ranker</Link>
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
