import {
  formatCategoryKeyLabel,
  formatSnapshotDateShort,
  type ProfileSnapshotDiff,
  type ProfileStatsSummary,
  type ShareAspectRatio,
  type ShareCardKind,
  type ShareCardTheme,
} from "@/core/sorting";

export interface ShareCardRenderOptions {
  kind: ShareCardKind;
  aspect: ShareAspectRatio;
  theme: ShareCardTheme;
  username: string;
  stats: ProfileStatsSummary;
  snapshotDateIso: string;
  publicPath: string;
  diff: ProfileSnapshotDiff | null;
  freshBadge: string | null;
}

interface CanvasPalette {
  paper: string;
  surface: string;
  subtle: string;
  ink: string;
  muted: string;
  border: string;
  shadow: string;
  dot: string;
  yellow: string;
  cyan: string;
  magenta: string;
  lime: string;
  neonInk: string;
  magentaInk: string;
}

const LIGHT_PALETTE: CanvasPalette = {
  paper: "#F4F0EA",
  surface: "#FFFFFF",
  subtle: "#E9E3D8",
  ink: "#09090B",
  muted: "#3F3F46",
  border: "#09090B",
  shadow: "#09090B",
  dot: "rgba(0, 0, 0, 0.11)",
  yellow: "#FFE600",
  cyan: "#00F0FF",
  magenta: "#FF2E93",
  lime: "#A3E635",
  neonInk: "#09090B",
  magentaInk: "#FFFFFF",
};

const DARK_PALETTE: CanvasPalette = {
  paper: "#111116",
  surface: "#1B1B22",
  subtle: "#262632",
  ink: "#F5F2EB",
  muted: "#C4C4D4",
  border: "#E4DFD5",
  shadow: "#000000",
  dot: "rgba(255, 255, 255, 0.10)",
  yellow: "#FFE600",
  cyan: "#00F0FF",
  magenta: "#FF2E93",
  lime: "#A3E635",
  neonInk: "#09090B",
  magentaInk: "#FFFFFF",
};

const DISPLAY_FONT = '"Archivo Black", Impact, "Arial Black", sans-serif';
const SANS_FONT = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const MONO_FONT = '"Space Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export function getShareCardDimensions(aspect: ShareAspectRatio): {
  width: number;
  height: number;
} {
  return aspect === "9:16"
    ? { width: 1080, height: 1920 }
    : { width: 1080, height: 1350 };
}

export function buildShareCardFilename(
  username: string,
  kind: ShareCardKind,
  aspect: ShareAspectRatio
): string {
  const safeUser = username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "profile";
  const aspectSlug = aspect === "9:16" ? "story" : "card";
  return `mal-ranker-${safeUser}-${kind}-${aspectSlug}.png`;
}

function getPersonaColors(
  accent: ProfileStatsSummary["persona"]["accent"],
  p: CanvasPalette
): { bg: string; fg: string } {
  switch (accent) {
    case "amber":
      return { bg: p.yellow, fg: p.neonInk };
    case "cyan":
      return { bg: p.cyan, fg: p.neonInk };
    case "emerald":
      return { bg: p.lime, fg: p.neonInk };
    case "fuchsia":
    case "rose":
      return { bg: p.magenta, fg: p.magentaInk };
  }
}

function drawBrutalBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  p: CanvasPalette,
  shadowOffset = 10,
  borderWidth = 5
): void {
  if (shadowOffset > 0) {
    ctx.fillStyle = p.shadow;
    ctx.fillRect(x + shadowOffset, y + shadowOffset, w, h);
  }
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.lineWidth = borderWidth;
  ctx.strokeStyle = p.border;
  ctx.strokeRect(x, y, w, h);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  let end = text.length;
  while (end > 1) {
    const candidate = `${text.slice(0, end).trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      return candidate;
    }
    end -= 1;
  }
  return "…";
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      current = next;
    } else {
      if (current) {
        lines.push(current);
      }
      current = word;
      if (lines.length === maxLines) {
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines) {
    const usedWords = lines.join(" ").split(/\s+/).length;
    if (usedWords < words.length) {
      lines[maxLines - 1] = truncateText(ctx, `${lines[maxLines - 1]!}…`, maxWidth);
    } else {
      lines[maxLines - 1] = truncateText(ctx, lines[maxLines - 1]!, maxWidth);
    }
  }

  return lines;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  bg: string,
  fg: string,
  p: CanvasPalette,
  fontSize = 22,
  padX = 18,
  height = 44
): number {
  ctx.font = `700 ${fontSize}px ${MONO_FONT}`;
  const textWidth = ctx.measureText(text).width;
  const w = Math.ceil(textWidth + padX * 2);
  drawBrutalBox(ctx, x, y, w, height, bg, p, 4, 3.5);
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y + height / 2 + 1);
  return w;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  p: CanvasPalette
): void {
  ctx.fillStyle = p.paper;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = p.dot;
  const step = 28;
  for (let y = 14; y < height; y += step) {
    for (let x = 14; x < width; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawHeader(
  ctx: CanvasRenderingContext2D,
  options: ShareCardRenderOptions,
  p: CanvasPalette,
  pad: number,
  width: number,
  isStory: boolean
): number {
  const contentW = width - pad * 2;
  const topY = isStory ? 96 : 56;

  // Masthead strip
  const sectionLabels: Record<ShareCardKind, string> = {
    champions: "HALL OF FAME",
    "taste-dna": "TASTE DNA",
    "arena-milestone": "ARENA MILESTONE",
    overview: "TASTE SNAPSHOT",
  };

  const brandW = drawPill(ctx, pad, topY, "MAL PAIRWISE RANKER", p.yellow, p.neonInk, p, 20, 18, 44);
  drawPill(ctx, pad + brandW + 14, topY, sectionLabels[options.kind], p.surface, p.ink, p, 20, 18, 44);

  if (options.freshBadge) {
    ctx.font = `700 20px ${MONO_FONT}`;
    const badgeW = Math.ceil(ctx.measureText(options.freshBadge).width + 36);
    drawPill(
      ctx,
      pad + contentW - badgeW,
      topY,
      options.freshBadge,
      p.magenta,
      p.magentaInk,
      p,
      20,
      18,
      44
    );
  }

  // User identity box
  const heroY = topY + 68;
  const heroH = isStory ? 210 : 178;
  drawBrutalBox(ctx, pad, heroY, contentW, heroH, p.surface, p, 12, 6);

  // Username
  ctx.fillStyle = p.ink;
  ctx.font = `900 ${isStory ? 54 : 48}px ${DISPLAY_FONT}`;
  ctx.textBaseline = "top";
  const displayName = truncateText(ctx, `@${options.username.toUpperCase()}`, contentW - 64);
  ctx.fillText(displayName, pad + 32, heroY + 26);

  // Persona badge
  const personaColors = getPersonaColors(options.stats.persona.accent, p);
  const personaY = heroY + (isStory ? 104 : 94);
  ctx.font = `700 22px ${MONO_FONT}`;
  const personaLabel = truncateText(ctx, options.stats.persona.title.toUpperCase(), contentW - 110);
  drawPill(ctx, pad + 32, personaY, personaLabel, personaColors.bg, personaColors.fg, p, 21, 18, 44);

  // Sub-context strip inside hero
  ctx.font = `700 19px ${MONO_FONT}`;
  ctx.fillStyle = p.muted;
  ctx.textBaseline = "bottom";
  const contextMeta = `${options.stats.totalComparisons.toLocaleString()} BATTLES  •  ${options.stats.uniqueComparedPercent}% LIBRARY RANKED`;
  ctx.fillText(truncateText(ctx, contextMeta, contentW - 64), pad + 32, heroY + heroH - 18);

  return heroY + heroH + (isStory ? 44 : 32);
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  options: ShareCardRenderOptions,
  p: CanvasPalette,
  pad: number,
  width: number,
  height: number,
  isStory: boolean
): void {
  const contentW = width - pad * 2;
  const footerH = 74;
  const footerY = height - (isStory ? 96 : 56) - footerH;

  drawBrutalBox(ctx, pad, footerY, contentW, footerH, p.surface, p, 8, 5);

  ctx.font = `700 21px ${MONO_FONT}`;
  ctx.fillStyle = p.ink;
  ctx.textBaseline = "middle";
  const leftText = truncateText(ctx, `mal-ranker • ${options.publicPath}`, contentW - 310);
  ctx.fillText(leftText, pad + 26, footerY + footerH / 2 + 1);

  const dateText = `SNAPSHOT ${formatSnapshotDateShort(options.snapshotDateIso)}`;
  ctx.fillStyle = p.muted;
  const dateWidth = ctx.measureText(dateText).width;
  ctx.fillText(dateText, pad + contentW - 26 - dateWidth, footerY + footerH / 2 + 1);
}

function drawChampionsCardBody(
  ctx: CanvasRenderingContext2D,
  options: ShareCardRenderOptions,
  p: CanvasPalette,
  pad: number,
  startY: number,
  width: number,
  isStory: boolean
): void {
  const contentW = width - pad * 2;
  const { stats } = options;
  let y = startY;

  ctx.font = `900 24px ${DISPLAY_FONT}`;
  ctx.fillStyle = p.ink;
  ctx.textBaseline = "top";
  ctx.fillText("TOP RANKED CHAMPIONS", pad, y);
  y += 42;

  const top3 = stats.topChosenCards.slice(0, 3);
  const rowH = isStory ? 172 : 144;
  const rowGap = isStory ? 28 : 22;
  const rankAccents = [
    { bg: p.yellow, fg: p.neonInk },
    { bg: p.cyan, fg: p.neonInk },
    { bg: p.magenta, fg: p.magentaInk },
  ];

  if (top3.length === 0) {
    drawBrutalBox(ctx, pad, y, contentW, 240, p.surface, p, 10, 5);
    ctx.font = `800 30px ${SANS_FONT}`;
    ctx.fillStyle = p.ink;
    ctx.textBaseline = "middle";
    ctx.fillText("No matchups recorded yet", pad + 36, y + 96);
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText("Pick a few battles in Endless Mode to crown your #1!", pad + 36, y + 150);
    y += 276;
  } else {
    top3.forEach((entry, index) => {
      const accent = rankAccents[index] ?? { bg: p.surface, fg: p.ink };
      drawBrutalBox(ctx, pad, y, contentW, rowH, p.surface, p, 10, 5);

      // Rank plate
      const plateW = 114;
      drawBrutalBox(ctx, pad + 20, y + 20, plateW, rowH - 40, accent.bg, p, 5, 4);
      ctx.font = `900 40px ${DISPLAY_FONT}`;
      ctx.fillStyle = accent.fg;
      ctx.textBaseline = "middle";
      const rankStr = `#0${index + 1}`;
      const rw = ctx.measureText(rankStr).width;
      ctx.fillText(rankStr, pad + 20 + (plateW - rw) / 2, y + rowH / 2 + 2);

      // Anime title + record
      const textX = pad + 158;
      const rightBadgeW = 152;
      const maxTitleW = contentW - 158 - rightBadgeW - 36;

      ctx.font = `800 ${isStory ? 34 : 30}px ${SANS_FONT}`;
      ctx.fillStyle = p.ink;
      ctx.textBaseline = "top";
      ctx.fillText(truncateText(ctx, entry.anime.titleEn, maxTitleW), textX, y + (isStory ? 36 : 26));

      ctx.font = `700 22px ${MONO_FONT}`;
      ctx.fillStyle = p.muted;
      const sub = `MAL ${entry.anime.malScore}/10  •  ${entry.wins}W–${entry.losses}L`;
      ctx.fillText(truncateText(ctx, sub, maxTitleW), textX, y + (isStory ? 96 : 78));

      // Win rate box
      const wrX = pad + contentW - rightBadgeW - 22;
      const wrH = rowH - 48;
      drawBrutalBox(ctx, wrX, y + 24, rightBadgeW, wrH, p.lime, p, 4, 4);
      ctx.font = `900 34px ${DISPLAY_FONT}`;
      ctx.fillStyle = p.neonInk;
      ctx.textBaseline = "middle";
      const wrStr = `${entry.winRate}%`;
      const wrW = ctx.measureText(wrStr).width;
      ctx.fillText(wrStr, wrX + (rightBadgeW - wrW) / 2, y + 24 + wrH * 0.42);
      ctx.font = `700 17px ${MONO_FONT}`;
      const labelW = ctx.measureText("WIN RATE").width;
      ctx.fillText("WIN RATE", wrX + (rightBadgeW - labelW) / 2, y + 24 + wrH * 0.77);

      y += rowH + rowGap;
    });
  }

  // Standout spotlight panel: Giant Slayer or Hot-Take stat
  const upset = stats.contrarian.biggestUpsets[0];
  const spotH = isStory ? 290 : 210;
  y += isStory ? 24 : 12;

  if (upset) {
    drawBrutalBox(ctx, pad, y, contentW, spotH, p.magenta, p, 10, 5);
    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillStyle = p.magentaInk;
    ctx.textBaseline = "top";
    ctx.fillText("BIGGEST GIANT SLAYER UPSET", pad + 30, y + 26);

    const marginLabel = `+${upset.upsetMargin.toFixed(2)} MAL`;
    ctx.font = `700 21px ${MONO_FONT}`;
    const mw = Math.ceil(ctx.measureText(marginLabel).width + 32);
    drawPill(ctx, pad + contentW - mw - 26, y + 20, marginLabel, p.yellow, p.neonInk, p, 20, 16, 40);

    ctx.font = `800 ${isStory ? 38 : 32}px ${SANS_FONT}`;
    ctx.fillStyle = p.magentaInk;
    ctx.fillText(truncateText(ctx, upset.winner.titleEn, contentW - 60), pad + 30, y + 78);

    ctx.font = `700 23px ${MONO_FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    const detail = `MAL ${upset.winnerMeanScore.toFixed(2)} defeated ${upset.loser.titleEn} (MAL ${upset.loserMeanScore.toFixed(2)})`;
    const wrapped = wrapTextLines(ctx, detail, contentW - 60, isStory ? 3 : 2);
    wrapped.forEach((line, idx) => {
      ctx.fillText(line, pad + 30, y + (isStory ? 142 : 128) + idx * 34);
    });
  } else {
    drawBrutalBox(ctx, pad, y, contentW, spotH, p.cyan, p, 10, 5);
    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillStyle = p.neonInk;
    ctx.textBaseline = "top";
    ctx.fillText("ARENA STANDING", pad + 30, y + 28);
    ctx.font = `900 ${isStory ? 42 : 34}px ${DISPLAY_FONT}`;
    ctx.fillText(
      `${stats.uniqueComparedEntries} OF ${stats.totalEntries} ANIME RANKED`,
      pad + 30,
      y + 76
    );
    ctx.font = `700 22px ${MONO_FONT}`;
    const lines = wrapTextLines(ctx, stats.persona.tagline, contentW - 60, 2);
    lines.forEach((line, idx) => {
      ctx.fillText(line, pad + 30, y + 136 + idx * 32);
    });
  }

  // Extra story footer strip (undefeated badge / fresh highlights) so 9:16 feels balanced
  if (isStory) {
    const extraY = y + spotH + 36;
    drawBrutalBox(ctx, pad, extraY, contentW, 180, p.yellow, p, 10, 5);
    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillStyle = p.neonInk;
    ctx.textBaseline = "top";
    ctx.fillText("TASTE SIGNATURE", pad + 30, extraY + 26);

    ctx.font = `700 26px ${SANS_FONT}`;
    const tagLines = wrapTextLines(ctx, stats.persona.tagline, contentW - 60, 3);
    tagLines.forEach((line, idx) => {
      ctx.fillText(line, pad + 30, extraY + 68 + idx * 34);
    });
  }
}

function drawTasteDnaCardBody(
  ctx: CanvasRenderingContext2D,
  options: ShareCardRenderOptions,
  p: CanvasPalette,
  pad: number,
  startY: number,
  width: number,
  isStory: boolean
): void {
  const contentW = width - pad * 2;
  const { stats } = options;
  let y = startY;

  // 1. Top Studios Panel
  const studiosH = isStory ? 440 : 340;
  drawBrutalBox(ctx, pad, y, contentW, studiosH, p.surface, p, 10, 5);
  ctx.font = `900 25px ${DISPLAY_FONT}`;
  ctx.fillStyle = p.ink;
  ctx.textBaseline = "top";
  ctx.fillText("TOP FAVORITE STUDIOS", pad + 30, y + 26);

  const studios = stats.topStudios.slice(0, 3);
  if (studios.length === 0) {
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText("Complete pairwise matchups to map your studio DNA.", pad + 30, y + 96);
  } else {
    const maxWins = Math.max(1, ...studios.map((s) => s.wins));
    const stepY = isStory ? 114 : 88;
    const barAccents = [p.yellow, p.cyan, p.lime];
    studios.forEach((studio, i) => {
      const sy = y + (isStory ? 92 : 76) + i * stepY;
      ctx.font = `800 26px ${SANS_FONT}`;
      ctx.fillStyle = p.ink;
      ctx.textBaseline = "top";
      ctx.fillText(truncateText(ctx, studio.key, contentW - 260), pad + 30, sy);

      ctx.font = `700 22px ${MONO_FONT}`;
      ctx.fillStyle = p.muted;
      const rightStr = `${studio.wins}W–${studio.losses}L  •  ${studio.winRate}%`;
      const rw = ctx.measureText(rightStr).width;
      ctx.fillText(rightStr, pad + contentW - 30 - rw, sy + 4);

      const barY = sy + 40;
      const barW = contentW - 60;
      const barH = isStory ? 34 : 26;
      ctx.fillStyle = p.subtle;
      ctx.fillRect(pad + 30, barY, barW, barH);
      const fillW = studio.wins > 0 ? Math.max(44, Math.round((studio.wins / maxWins) * barW)) : 0;
      if (fillW > 0) {
        ctx.fillStyle = barAccents[i] ?? p.yellow;
        ctx.fillRect(pad + 30, barY, fillW, barH);
      }
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = p.border;
      ctx.strokeRect(pad + 30, barY, barW, barH);
    });
  }

  y += studiosH + (isStory ? 38 : 26);

  // 2. Signature Genres Panel
  const genresH = isStory ? 310 : 225;
  drawBrutalBox(ctx, pad, y, contentW, genresH, p.surface, p, 10, 5);
  ctx.font = `900 25px ${DISPLAY_FONT}`;
  ctx.fillStyle = p.ink;
  ctx.textBaseline = "top";
  ctx.fillText("SIGNATURE GENRES", pad + 30, y + 26);

  const genres = stats.topGenres.slice(0, 3);
  if (genres.length === 0) {
    ctx.font = `700 22px ${MONO_FONT}`;
    ctx.fillStyle = p.muted;
    ctx.fillText("Uncharted genres — start comparing!", pad + 30, y + 92);
  } else {
    const cardGap = 20;
    const chipW = Math.floor((contentW - 60 - cardGap * 2) / 3);
    const chipH = isStory ? 185 : 122;
    const chipBgs = [p.magenta, p.yellow, p.cyan];
    const chipFgs = [p.magentaInk, p.neonInk, p.neonInk];
    genres.forEach((genre, i) => {
      const gx = pad + 30 + i * (chipW + cardGap);
      const gy = y + (isStory ? 86 : 74);
      drawBrutalBox(ctx, gx, gy, chipW, chipH, chipBgs[i] ?? p.yellow, p, 6, 4);
      ctx.fillStyle = chipFgs[i] ?? p.neonInk;
      ctx.font = `800 25px ${SANS_FONT}`;
      ctx.textBaseline = "top";
      ctx.fillText(truncateText(ctx, genre.key, chipW - 28), gx + 16, gy + (isStory ? 28 : 18));

      ctx.font = `900 ${isStory ? 44 : 34}px ${DISPLAY_FONT}`;
      ctx.fillText(`${genre.winRate}%`, gx + 16, gy + (isStory ? 78 : 56));

      ctx.font = `700 18px ${MONO_FONT}`;
      ctx.fillText(`${genre.wins}W–${genre.losses}L`, gx + 16, gy + chipH - 32);
    });
  }

  y += genresH + (isStory ? 38 : 26);

  // 3. Favorite Era + Peak Season Split
  const splitGap = 24;
  const tileW = Math.floor((contentW - splitGap) / 2);
  const tileH = isStory ? 260 : 185;

  const bestEra =
    [...stats.eraBreakdown].sort((a, b) => b.wins - a.wins || b.winRate - a.winRate)[0] ?? null;
  const bestSeason =
    [...stats.seasonAffinity].sort((a, b) => b.wins - a.wins || b.winRate - a.winRate)[0] ?? null;

  drawBrutalBox(ctx, pad, y, tileW, tileH, p.cyan, p, 10, 5);
  ctx.fillStyle = p.neonInk;
  ctx.font = `700 20px ${MONO_FONT}`;
  ctx.textBaseline = "top";
  ctx.fillText("FAVORITE ERA", pad + 26, y + 24);
  ctx.font = `900 ${isStory ? 48 : 40}px ${DISPLAY_FONT}`;
  ctx.fillText(bestEra ? bestEra.key : "BALANCED", pad + 26, y + (isStory ? 80 : 66));
  ctx.font = `700 21px ${MONO_FONT}`;
  ctx.fillText(
    bestEra ? `${bestEra.winRate}% WR • ${bestEra.wins}W–${bestEra.losses}L` : "Across all decades",
    pad + 26,
    y + tileH - 44
  );

  const rightX = pad + tileW + splitGap;
  drawBrutalBox(ctx, rightX, y, tileW, tileH, p.lime, p, 10, 5);
  ctx.fillStyle = p.neonInk;
  ctx.font = `700 20px ${MONO_FONT}`;
  ctx.fillText("PEAK SEASON", rightX + 26, y + 24);
  ctx.font = `900 ${isStory ? 48 : 40}px ${DISPLAY_FONT}`;
  ctx.fillText(bestSeason ? bestSeason.key.toUpperCase() : "ALL SEASONS", rightX + 26, y + (isStory ? 80 : 66));
  ctx.font = `700 21px ${MONO_FONT}`;
  ctx.fillText(
    bestSeason ? `${bestSeason.winRate}% WR • ${bestSeason.wins}W–${bestSeason.losses}L` : "Balanced bias",
    rightX + 26,
    y + tileH - 44
  );
}

function drawArenaMilestoneCardBody(
  ctx: CanvasRenderingContext2D,
  options: ShareCardRenderOptions,
  p: CanvasPalette,
  pad: number,
  startY: number,
  width: number,
  isStory: boolean
): void {
  const contentW = width - pad * 2;
  const { stats } = options;
  const gap = 24;
  const tileW = Math.floor((contentW - gap) / 2);
  const tileH = isStory ? 310 : 230;
  let y = startY;

  const tiles = [
    {
      label: "LIBRARY COMPARED",
      value: `${stats.uniqueComparedPercent}%`,
      sub: `${stats.uniqueComparedEntries} / ${stats.totalEntries} anime`,
      bg: p.cyan,
      fg: p.neonInk,
    },
    {
      label: "PAIRWISE DECISIONS",
      value: stats.totalComparisons.toLocaleString(),
      sub: `${stats.overallCompletionPercent}% of ${stats.totalPossiblePairs.toLocaleString()} pairs`,
      bg: p.yellow,
      fg: p.neonInk,
    },
    {
      label: "HOT-TAKE INDEX",
      value:
        stats.contrarian.evaluatedComparisons > 0
          ? `${stats.contrarian.contrarianPercent}%`
          : "—",
      sub:
        stats.contrarian.evaluatedComparisons > 0
          ? `${stats.contrarian.contrarianWins} upsets • ${stats.contrarian.consensusPercent}% MAL`
          : "Pick matchups to reveal",
      bg: p.magenta,
      fg: p.magentaInk,
    },
    {
      label: "WATCH TIME LOGGED",
      value: `${stats.totalLibraryHours.toLocaleString()}h`,
      sub: `${stats.totalComparedHours.toLocaleString()}h compared`,
      bg: p.lime,
      fg: p.neonInk,
    },
  ];

  tiles.forEach((tile, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = pad + col * (tileW + gap);
    const ty = y + row * (tileH + gap);

    drawBrutalBox(ctx, tx, ty, tileW, tileH, tile.bg, p, 10, 5);
    ctx.fillStyle = tile.fg;
    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.textBaseline = "top";
    ctx.fillText(tile.label, tx + 28, ty + 28);

    ctx.font = `900 ${isStory ? 74 : 62}px ${DISPLAY_FONT}`;
    ctx.fillText(truncateText(ctx, tile.value, tileW - 56), tx + 28, ty + (isStory ? 96 : 74));

    ctx.font = `700 21px ${MONO_FONT}`;
    ctx.fillText(truncateText(ctx, tile.sub, tileW - 56), tx + 28, ty + tileH - 48);
  });

  y += (tileH + gap) * 2 + (isStory ? 24 : 12);

  // Format & Source Split panel
  const splitH = isStory ? 350 : 250;
  drawBrutalBox(ctx, pad, y, contentW, splitH, p.surface, p, 10, 5);
  ctx.fillStyle = p.ink;
  ctx.font = `900 25px ${DISPLAY_FONT}`;
  ctx.textBaseline = "top";
  ctx.fillText("MEDIA FORMAT & SOURCE SPLIT", pad + 30, y + 28);

  const topMedia = stats.mediaTypeStats[0];
  const topSource = stats.sourceStats[0];

  const innerW = Math.floor((contentW - 60 - 24) / 2);
  const innerY = y + (isStory ? 94 : 82);
  const innerH = splitH - (isStory ? 128 : 112);

  drawBrutalBox(ctx, pad + 30, innerY, innerW, innerH, p.subtle, p, 6, 4);
  ctx.fillStyle = p.muted;
  ctx.font = `700 19px ${MONO_FONT}`;
  ctx.fillText("TOP FORMAT", pad + 52, innerY + 22);
  ctx.fillStyle = p.ink;
  ctx.font = `900 38px ${DISPLAY_FONT}`;
  ctx.fillText(
    topMedia ? formatCategoryKeyLabel(topMedia.key).toUpperCase() : "—",
    pad + 52,
    innerY + (isStory ? 76 : 58)
  );
  ctx.fillStyle = p.muted;
  ctx.font = `700 20px ${MONO_FONT}`;
  ctx.fillText(
    topMedia ? `${topMedia.winRate}% WR • ${topMedia.wins}W–${topMedia.losses}L` : "No picks yet",
    pad + 52,
    innerY + innerH - 36
  );

  const rightInnerX = pad + 30 + innerW + 24;
  drawBrutalBox(ctx, rightInnerX, innerY, innerW, innerH, p.subtle, p, 6, 4);
  ctx.fillStyle = p.muted;
  ctx.font = `700 19px ${MONO_FONT}`;
  ctx.fillText("TOP SOURCE", rightInnerX + 22, innerY + 22);
  ctx.fillStyle = p.ink;
  ctx.font = `900 36px ${DISPLAY_FONT}`;
  ctx.fillText(
    topSource ? truncateText(ctx, formatCategoryKeyLabel(topSource.key).toUpperCase(), innerW - 44) : "—",
    rightInnerX + 22,
    innerY + (isStory ? 76 : 58)
  );
  ctx.fillStyle = p.muted;
  ctx.font = `700 20px ${MONO_FONT}`;
  ctx.fillText(
    topSource ? `${topSource.winRate}% WR • ${topSource.wins}W–${topSource.losses}L` : "No picks yet",
    rightInnerX + 22,
    innerY + innerH - 36
  );
}

function drawOverviewCardBody(
  ctx: CanvasRenderingContext2D,
  options: ShareCardRenderOptions,
  p: CanvasPalette,
  pad: number,
  startY: number,
  width: number,
  isStory: boolean
): void {
  const contentW = width - pad * 2;
  const { stats } = options;
  let y = startY;

  // Tagline Banner
  const tagH = isStory ? 190 : 146;
  drawBrutalBox(ctx, pad, y, contentW, tagH, p.yellow, p, 10, 5);
  ctx.fillStyle = p.neonInk;
  ctx.font = `700 19px ${MONO_FONT}`;
  ctx.textBaseline = "top";
  ctx.fillText("TASTE PERSONA", pad + 28, y + 22);

  ctx.font = `800 ${isStory ? 30 : 26}px ${SANS_FONT}`;
  const lines = wrapTextLines(ctx, stats.persona.tagline, contentW - 56, 3);
  lines.forEach((line, idx) => {
    ctx.fillText(line, pad + 28, y + 58 + idx * (isStory ? 38 : 32));
  });

  y += tagH + (isStory ? 34 : 24);

  // 3-column mini KPIs
  const gap = 20;
  const colW = Math.floor((contentW - gap * 2) / 3);
  const colH = isStory ? 200 : 162;
  const minis = [
    { label: "BATTLES", val: stats.totalComparisons.toLocaleString(), bg: p.cyan, fg: p.neonInk },
    { label: "COMPARED", val: `${stats.uniqueComparedPercent}%`, bg: p.lime, fg: p.neonInk },
    {
      label: "HOT-TAKE",
      val: stats.contrarian.evaluatedComparisons > 0 ? `${stats.contrarian.contrarianPercent}%` : "—",
      bg: p.magenta,
      fg: p.magentaInk,
    },
  ];

  minis.forEach((m, i) => {
    const mx = pad + i * (colW + gap);
    drawBrutalBox(ctx, mx, y, colW, colH, m.bg, p, 8, 5);
    ctx.fillStyle = m.fg;
    ctx.font = `700 19px ${MONO_FONT}`;
    ctx.textBaseline = "top";
    ctx.fillText(m.label, mx + 22, y + 24);
    ctx.font = `900 ${isStory ? 54 : 46}px ${DISPLAY_FONT}`;
    ctx.fillText(truncateText(ctx, m.val, colW - 44), mx + 22, y + (isStory ? 84 : 68));
  });

  y += colH + (isStory ? 38 : 26);

  // 3 Concise Spotlight Rows
  const champ = stats.topChosenCards[0];
  const studio = stats.topStudios[0];
  const genre = stats.topGenres[0];
  const bestEra =
    [...stats.eraBreakdown].sort((a, b) => b.wins - a.wins || b.winRate - a.winRate)[0] ?? null;

  const rows = [
    {
      tag: "#1 CHAMPION",
      tagBg: p.yellow,
      tagFg: p.neonInk,
      title: champ ? champ.anime.titleEn : "No champion crowned yet",
      meta: champ ? `${champ.wins}W–${champ.losses}L • ${champ.winRate}% win rate` : "Start sorting in Endless Mode",
    },
    {
      tag: "TOP STUDIO",
      tagBg: p.cyan,
      tagFg: p.neonInk,
      title: studio ? studio.key : "Uncharted Studio",
      meta: studio ? `${studio.winRate}% win rate • ${studio.entryCount} entries` : "Rank more anime to reveal",
    },
    {
      tag: "GENRE & ERA",
      tagBg: p.lime,
      tagFg: p.neonInk,
      title: genre ? `${genre.key}${bestEra ? ` • ${bestEra.key}` : ""}` : bestEra?.key ?? "All Genres",
      meta: genre ? `${genre.winRate}% genre win rate • ${stats.totalLibraryHours.toLocaleString()}h logged` : `${stats.totalLibraryHours.toLocaleString()}h watch time logged`,
    },
  ];

  const rowH = isStory ? 182 : 138;
  const rowGap = isStory ? 26 : 18;
  rows.forEach((r) => {
    drawBrutalBox(ctx, pad, y, contentW, rowH, p.surface, p, 8, 5);
    const pillW = drawPill(ctx, pad + 24, y + (isStory ? 24 : 18), r.tag, r.tagBg, r.tagFg, p, 18, 14, 36);
    void pillW;
    ctx.fillStyle = p.ink;
    ctx.font = `800 ${isStory ? 34 : 28}px ${SANS_FONT}`;
    ctx.textBaseline = "top";
    ctx.fillText(truncateText(ctx, r.title, contentW - 56), pad + 24, y + (isStory ? 76 : 64));

    ctx.fillStyle = p.muted;
    ctx.font = `700 20px ${MONO_FONT}`;
    ctx.fillText(truncateText(ctx, r.meta, contentW - 56), pad + 24, y + rowH - (isStory ? 40 : 32));

    y += rowH + rowGap;
  });
}

export function renderShareCardToCanvas(
  canvas: HTMLCanvasElement,
  options: ShareCardRenderOptions
): void {
  const { width, height } = getShareCardDimensions(options.aspect);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const p = options.theme === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  const isStory = options.aspect === "9:16";
  const pad = 56;

  drawBackground(ctx, width, height, p);
  const bodyY = drawHeader(ctx, options, p, pad, width, isStory);

  switch (options.kind) {
    case "champions":
      drawChampionsCardBody(ctx, options, p, pad, bodyY, width, isStory);
      break;
    case "taste-dna":
      drawTasteDnaCardBody(ctx, options, p, pad, bodyY, width, isStory);
      break;
    case "arena-milestone":
      drawArenaMilestoneCardBody(ctx, options, p, pad, bodyY, width, isStory);
      break;
    case "overview":
      drawOverviewCardBody(ctx, options, p, pad, bodyY, width, isStory);
      break;
  }

  drawFooter(ctx, options, p, pad, width, height, isStory);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}
