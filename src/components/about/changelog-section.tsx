"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ChevronsDown, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  APP_CHANGELOG,
  CHANGELOG_EXPAND_STEP,
  CHANGELOG_INITIAL_VISIBLE,
  computeChangelogSlice,
  getNextExpandedCount,
  type ChangelogChangeType,
  type ChangelogRelease,
} from "@/data/changelog";

interface ChangelogSectionProps {
  releases?: readonly ChangelogRelease[];
  initialVisibleCount?: number;
  stepSize?: number;
}

const CHANGE_TYPE_BADGE: Record<
  ChangelogChangeType,
  { label: string; variant: "success" | "secondary" | "default" | "magenta" }
> = {
  added: { label: "ADDED", variant: "success" },
  improved: { label: "IMPROVED", variant: "secondary" },
  fixed: { label: "FIXED", variant: "default" },
  security: { label: "SECURITY", variant: "magenta" },
};

export function ChangelogSection({
  releases = APP_CHANGELOG,
  initialVisibleCount = CHANGELOG_INITIAL_VISIBLE,
  stepSize = CHANGELOG_EXPAND_STEP,
}: ChangelogSectionProps) {
  const [visibleCount, setVisibleCount] = useState(initialVisibleCount);

  const slice = computeChangelogSlice(releases, visibleCount, initialVisibleCount, stepSize);

  const handleExpandNext = () => {
    setVisibleCount((prev) => getNextExpandedCount(prev, slice.totalCount, stepSize));
  };

  const handleExpandAll = () => {
    setVisibleCount(slice.totalCount);
  };

  const handleCollapse = () => {
    setVisibleCount(initialVisibleCount);
  };

  return (
    <section id="changelog" data-testid="about-changelog" className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Badge variant="magenta">SECTION 04 • RELEASE HISTORY</Badge>
          <h2 className="font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
            App Changelog
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="changelog-count"
            className="inline-flex items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000]"
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>
              Showing {slice.visibleCount} of {slice.totalCount} versions
            </span>
          </span>
        </div>
      </div>

      <div className="space-y-4">
        {slice.visibleItems.map((release, index) => {
          const isLatest = index === 0;
          return (
            <Card
              key={release.version}
              data-testid={`changelog-version-${release.version}`}
              className="overflow-hidden"
            >
              <CardHeader
                className={`border-b-2 border-black py-3.5 ${
                  isLatest ? "bg-[#FFE600]" : "bg-[#F4F0EA]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="inline-flex rounded-[2px] border-2 border-black bg-white px-2 py-0.5 font-mono text-xs font-bold text-black shadow-[2px_2px_0px_#000000]">
                      {release.version}
                    </span>
                    {isLatest ? <Badge variant="magenta">LATEST</Badge> : null}
                    <CardTitle className="text-sm sm:text-base">{release.title}</CardTitle>
                  </div>
                  <time
                    dateTime={release.date}
                    className="shrink-0 rounded-[2px] border-2 border-black bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-black"
                  >
                    {release.date}
                  </time>
                </div>
                <CardDescription
                  className={`pt-1 font-medium leading-relaxed ${
                    isLatest ? "text-black/80" : "text-[#3F3F46]"
                  }`}
                >
                  {release.summary}
                </CardDescription>
              </CardHeader>

              <CardContent className="pt-4">
                <ul className="space-y-2.5">
                  {release.changes.map((change) => {
                    const badgeConfig = CHANGE_TYPE_BADGE[change.type];
                    return (
                      <li
                        key={`${release.version}-${change.text}`}
                        className="flex items-start gap-2.5 text-xs leading-relaxed text-[#27272A] sm:text-sm"
                      >
                        <Badge
                          variant={badgeConfig.variant}
                          className="mt-0.5 w-[76px] shrink-0 justify-center px-1.5 py-0 text-[10px]"
                        >
                          {badgeConfig.label}
                        </Badge>
                        <span className="min-w-0">{change.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Expand / Collapse Controls */}
      {slice.canExpand || slice.canCollapse ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border-[3px] border-black bg-white p-3.5 shadow-[4px_4px_0px_#000000] sm:p-4">
          <p className="font-mono text-[11px] font-bold uppercase text-[#3F3F46]">
            {slice.remainingCount > 0
              ? `${slice.remainingCount} older ${
                  slice.remainingCount === 1 ? "version" : "versions"
                } collapsed`
              : `All ${slice.totalCount} versions expanded`}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {slice.canExpand ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  onClick={handleExpandNext}
                  data-testid="changelog-expand-next"
                >
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Expand Next {stepSize}
                    {slice.nextExpandCount < stepSize ? ` (+${slice.nextExpandCount})` : ""}
                  </span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={handleExpandAll}
                  data-testid="changelog-expand-all"
                >
                  <ChevronsDown className="h-3.5 w-3.5 shrink-0" />
                  <span>Expand All ({slice.totalCount})</span>
                </Button>
              </>
            ) : null}

            {slice.canCollapse ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCollapse}
                data-testid="changelog-collapse"
              >
                <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                <span>Collapse to Latest</span>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
