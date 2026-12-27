"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Moon,
  Share2,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatShareCardText,
  orderShareCards,
  type ProfileSnapshotDiff,
  type ProfileStatsSummary,
  type ShareAspectRatio,
  type ShareCardKind,
  type ShareCardTheme,
} from "@/core/sorting";
import {
  buildShareCardFilename,
  canvasToPngBlob,
  renderShareCardToCanvas,
} from "@/lib/profile/share-card-canvas";

interface ProfileShareModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  username: string;
  stats: ProfileStatsSummary;
  snapshotDateIso: string;
  publicPath: string;
  diff: ProfileSnapshotDiff | null;
}

type ShareMode = "image" | "text";

function emptySubscribe(): () => void {
  return () => {};
}

function getClientOrigin(): string {
  return typeof window !== "undefined" ? window.location.origin : "";
}

function getCanWebShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

function detectInitialCardTheme(): ShareCardTheme {
  if (typeof document !== "undefined" && document.documentElement.classList.contains("dark")) {
    return "dark";
  }
  return "light";
}

export function ProfileShareModal({
  open,
  onOpenChange,
  username,
  stats,
  snapshotDateIso,
  publicPath,
  diff,
}: ProfileShareModalProps) {
  const orderedCards = useMemo(() => orderShareCards(diff), [diff]);
  const defaultCardKind: ShareCardKind = orderedCards[0]?.kind ?? "champions";

  const [selectedKindOverride, setSelectedKindOverride] = useState<ShareCardKind | null>(null);
  const [mode, setMode] = useState<ShareMode>("image");
  const [aspect, setAspect] = useState<ShareAspectRatio>("4:5");
  const [cardThemeOverride, setCardThemeOverride] = useState<ShareCardTheme | null>(null);

  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [actionStatus, setActionStatus] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin = useSyncExternalStore(emptySubscribe, getClientOrigin, () => "");
  const canWebShare = useSyncExternalStore(emptySubscribe, getCanWebShare, () => false);
  const documentCardTheme = useSyncExternalStore(
    emptySubscribe,
    detectInitialCardTheme,
    () => "light" as ShareCardTheme
  );

  const selectedKind = selectedKindOverride ?? defaultCardKind;
  const cardTheme = cardThemeOverride ?? documentCardTheme;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setSelectedKindOverride(null);
        setCardThemeOverride(null);
        setActionStatus(null);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange]
  );

  const publicProfileUrl = origin ? `${origin}${publicPath}` : publicPath;

  const activeCard = useMemo(
    () => orderedCards.find((c) => c.kind === selectedKind) ?? orderedCards[0]!,
    [orderedCards, selectedKind]
  );

  const formattedText = useMemo(
    () =>
      formatShareCardText(activeCard.kind, {
        username,
        stats,
        snapshotDateIso,
        publicProfileUrl,
        diff,
      }),
    [activeCard.kind, diff, publicProfileUrl, snapshotDateIso, stats, username]
  );

  // Re-render HTML5 Canvas whenever modal opens or card selection/format changes
  useEffect(() => {
    if (!open || mode !== "image") {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (!canvas) {
        return;
      }
      renderShareCardToCanvas(canvas, {
        kind: activeCard.kind,
        aspect,
        theme: cardTheme,
        username,
        stats,
        snapshotDateIso,
        publicPath,
        diff,
        freshBadge: activeCard.freshBadge,
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [
    open,
    mode,
    activeCard.kind,
    activeCard.freshBadge,
    aspect,
    cardTheme,
    username,
    stats,
    snapshotDateIso,
    publicPath,
    diff,
  ]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(publicProfileUrl);
      setCopiedLink(true);
      setActionStatus("Public profile link copied!");
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setActionStatus("Could not access clipboard — copy the link directly.");
    }
  }, [publicProfileUrl]);

  const handleCopyText = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(formattedText);
      setCopiedText(true);
      setActionStatus("Formatted card text copied!");
      window.setTimeout(() => setCopiedText(false), 2200);
    } catch {
      setActionStatus("Could not access clipboard — select and copy text manually.");
    }
  }, [formattedText]);

  const handleDownloadPng = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const blob = await canvasToPngBlob(canvas);
    if (!blob) {
      setActionStatus("Could not generate PNG image.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = buildShareCardFilename(username, activeCard.kind, aspect);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setActionStatus("PNG card downloaded!");
  }, [activeCard.kind, aspect, username]);

  const handleCopyImage = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const blob = await canvasToPngBlob(canvas);
    if (!blob) {
      setActionStatus("Could not generate PNG image.");
      return;
    }
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.write !== "function" ||
      typeof ClipboardItem === "undefined"
    ) {
      setActionStatus("Image clipboard copy isn't supported here — use Download PNG.");
      return;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopiedImage(true);
      setActionStatus("Card PNG copied to clipboard!");
      window.setTimeout(() => setCopiedImage(false), 2200);
    } catch {
      setActionStatus("Browser blocked image clipboard copy — use Download PNG.");
    }
  }, []);

  const handleNativeShare = useCallback(async () => {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
      return;
    }
    try {
      if (mode === "image" && canvasRef.current) {
        const blob = await canvasToPngBlob(canvasRef.current);
        if (blob && typeof File !== "undefined") {
          const file = new File(
            [blob],
            buildShareCardFilename(username, activeCard.kind, aspect),
            { type: "image/png" }
          );
          if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `${username}'s Anime Taste Profile`,
              text: `${username}'s ${activeCard.label} on MAL Pairwise Ranker`,
              files: [file],
            });
            return;
          }
        }
      }
      await navigator.share({
        title: `${username}'s Anime Taste Profile`,
        text: formattedText,
        url: publicProfileUrl,
      });
    } catch {
      // User dismissed native share sheet — ignore silently
    }
  }, [activeCard.kind, activeCard.label, aspect, formattedText, mode, publicProfileUrl, username]);

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px]" />
        <Dialog.Content
          data-testid="profile-share-modal"
          className="fixed top-1/2 left-1/2 z-50 max-h-[90dvh] w-[calc(100vw-20px)] max-w-4xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto overflow-x-hidden rounded-[2px] border-[3px] border-black bg-white p-3.5 text-black shadow-[6px_6px_0px_#000000] focus:outline-none sm:p-6"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Title className="font-display text-base uppercase tracking-tight text-black sm:text-xl">
                  Share Profile Cards
                </Dialog.Title>
                {diff?.hasChanges ? (
                  <Badge variant="magenta" className="text-[10px]">
                    <Sparkles className="mr-1 h-3 w-3" />
                    Freshly Updated First
                  </Badge>
                ) : null}
              </div>
              <Dialog.Description className="mt-1 font-mono text-[11px] text-[#3F3F46] sm:text-xs">
                Export crisp zine cards, copy formatted stats text, or share your static public URL.
              </Dialog.Description>
            </div>

            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close share dialog"
                data-testid="share-modal-close"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#F4F0EA] text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FF2E93] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Public Profile Link Strip */}
          <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 sm:flex-nowrap">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Link2 className="h-4 w-4 shrink-0 text-black" />
              <span
                data-testid="share-public-url"
                className="min-w-0 truncate font-mono text-[11px] font-bold text-black sm:text-xs"
              >
                {publicProfileUrl}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleCopyLink}
                data-testid="share-copy-link-button"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedLink ? "Copied" : "Copy Link"}</span>
              </Button>
              <Button asChild size="sm" variant="outline">
                <a
                  href={publicPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="share-open-public-link"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Open</span>
                </a>
              </Button>
            </div>
          </div>

          {/* Fresh highlights strip if snapshot recently updated */}
          {diff?.hasChanges && diff.highlights.length > 0 ? (
            <div
              className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5"
              data-testid="share-fresh-highlights"
            >
              <span className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                Latest changes:
              </span>
              {diff.highlights.map((note) => (
                <Badge key={note} variant="success" className="max-w-full truncate text-[10px]">
                  {note}
                </Badge>
              ))}
            </div>
          ) : null}

          {/* Main 2-column content */}
          <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 md:grid-cols-12">
            {/* Controls Column */}
            <div className="min-w-0 space-y-3.5 md:order-2 md:col-span-5">
              {/* Format Toggle (Image vs Formatted Text) */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                  1. Share Format
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("image")}
                    data-testid="share-mode-image"
                    className={`flex items-center justify-center gap-1.5 rounded-[2px] border-2 border-black px-2.5 py-2 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#000000] transition-colors cursor-pointer ${
                      mode === "image"
                        ? "bg-[#FFE600] text-black"
                        : "bg-white text-black hover:bg-[#F4F0EA]"
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                    <span>Image Card</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("text")}
                    data-testid="share-mode-text"
                    className={`flex items-center justify-center gap-1.5 rounded-[2px] border-2 border-black px-2.5 py-2 font-mono text-[11px] font-bold uppercase shadow-[2px_2px_0px_#000000] transition-colors cursor-pointer ${
                      mode === "text"
                        ? "bg-[#00F0FF] text-black"
                        : "bg-white text-black hover:bg-[#F4F0EA]"
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span>Formatted Text</span>
                  </button>
                </div>
              </div>

              {/* Card Deck Picker (Freshly updated first) */}
              <div>
                <p className="mb-1.5 font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                  2. Curated Card
                </p>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
                  {orderedCards.map((card) => {
                    const selected = card.kind === activeCard.kind;
                    return (
                      <button
                        key={card.kind}
                        type="button"
                        onClick={() => setSelectedKindOverride(card.kind)}
                        data-testid={`share-card-option-${card.kind}`}
                        aria-pressed={selected}
                        className={`min-w-0 rounded-[2px] border-2 border-black p-2 text-left shadow-[2px_2px_0px_#000000] transition-all cursor-pointer ${
                          selected
                            ? "bg-[#FFE600] text-black"
                            : "bg-[#F4F0EA] text-black hover:bg-white"
                        }`}
                      >
                        <div className="flex min-w-0 items-center justify-between gap-1.5">
                          <span className="truncate font-mono text-[11px] font-bold uppercase">
                            {card.shortLabel}
                          </span>
                          {card.freshBadge ? (
                            <span className="shrink-0 rounded-[2px] border border-black bg-[#FF2E93] px-1 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                              {card.freshBadge}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[10px] font-medium text-[#3F3F46]">
                          {card.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Image Options (Aspect Ratio + Card Ink Theme) */}
              {mode === "image" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="mb-1 font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                      Aspect
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAspect("4:5")}
                        data-testid="share-aspect-4-5"
                        className={`flex-1 rounded-[2px] border-2 border-black px-2 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          aspect === "4:5"
                            ? "bg-[#00F0FF] text-black"
                            : "bg-white text-black hover:bg-[#F4F0EA]"
                        }`}
                      >
                        4:5 Feed
                      </button>
                      <button
                        type="button"
                        onClick={() => setAspect("9:16")}
                        data-testid="share-aspect-9-16"
                        className={`flex-1 rounded-[2px] border-2 border-black px-2 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          aspect === "9:16"
                            ? "bg-[#00F0FF] text-black"
                            : "bg-white text-black hover:bg-[#F4F0EA]"
                        }`}
                      >
                        9:16 Story
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="mb-1 font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                      Card Ink
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCardThemeOverride("light")}
                        data-testid="share-theme-light"
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-[2px] border-2 border-black px-2 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          cardTheme === "light"
                            ? "bg-[#FFE600] text-black"
                            : "bg-white text-black hover:bg-[#F4F0EA]"
                        }`}
                      >
                        <Sun className="h-3 w-3 shrink-0" />
                        <span>Light</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCardThemeOverride("dark")}
                        data-testid="share-theme-dark"
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-[2px] border-2 border-black px-2 py-1.5 font-mono text-[10px] font-bold uppercase cursor-pointer ${
                          cardTheme === "dark"
                            ? "bg-[#FFE600] text-black"
                            : "bg-white text-black hover:bg-[#F4F0EA]"
                        }`}
                      >
                        <Moon className="h-3 w-3 shrink-0" />
                        <span>Dark</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2 pt-1">
                {mode === "image" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleDownloadPng}
                      data-testid="share-download-png"
                      className="flex-1"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download PNG</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={handleCopyImage}
                      data-testid="share-copy-image"
                      className="flex-1"
                    >
                      {copiedImage ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedImage ? "Copied" : "Copy Image"}</span>
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleCopyText}
                    data-testid="share-copy-text"
                    className="flex-1"
                  >
                    {copiedText ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedText ? "Text Copied!" : "Copy Text"}</span>
                  </Button>
                )}

                {canWebShare ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleNativeShare}
                    data-testid="share-native-button"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share</span>
                  </Button>
                ) : null}
              </div>

              {actionStatus ? (
                <p
                  role="status"
                  data-testid="share-action-status"
                  className="rounded-[2px] border-2 border-black bg-[#A3E635] px-2.5 py-1.5 font-mono text-[11px] font-bold text-black"
                >
                  {actionStatus}
                </p>
              ) : null}
            </div>

            {/* Live Preview Column */}
            <div className="min-w-0 md:order-1 md:col-span-7">
              {mode === "image" ? (
                <div className="flex flex-col items-center justify-center rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3">
                  <div
                    className={`w-full overflow-hidden rounded-[2px] border-2 border-black shadow-[4px_4px_0px_#000000] ${
                      aspect === "9:16" ? "max-w-[235px] sm:max-w-[260px]" : "max-w-[330px] sm:max-w-[380px]"
                    }`}
                  >
                    <canvas
                      ref={canvasRef}
                      data-testid="share-card-canvas"
                      data-card-kind={activeCard.kind}
                      data-aspect={aspect}
                      className="block h-auto w-full"
                    />
                  </div>
                  <p className="mt-2 font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                    {activeCard.label} • {aspect === "9:16" ? "1080×1920 Story PNG" : "1080×1350 Feed PNG"}
                  </p>
                </div>
              ) : (
                <div className="rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
                      Ready-to-paste text ({activeCard.shortLabel})
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      Plain Text
                    </Badge>
                  </div>
                  <pre
                    data-testid="share-text-preview"
                    className="max-h-[360px] overflow-auto whitespace-pre-wrap break-words rounded-[2px] border-2 border-black bg-white p-3 font-mono text-[11px] leading-relaxed text-black sm:text-xs"
                  >
                    {formattedText}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
