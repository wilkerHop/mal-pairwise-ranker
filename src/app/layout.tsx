import type { Metadata } from "next";
import { Archivo_Black, Plus_Jakarta_Sans, Space_Mono } from "next/font/google";
import { DevPreviewFloatingSwitch } from "@/components/auth/dev-preview-switch";
import { isPreviewDevModeAllowed } from "@/lib/auth/dev-preview";
import "./globals.css";

const archivoBlack = Archivo_Black({
  weight: "400",
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

const spaceMono = Space_Mono({
  weight: ["400", "700"],
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "MAL Pairwise Ranker",
  description:
    "Manually sort and rank your MyAnimeList scored anime through exhaustive pairwise comparisons across isolated collections.",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=null;try{s=localStorage.getItem("mal-ranker-theme");}catch(e){}var prefersDark=false;try{prefersDark=!!(window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);}catch(e){}var d=s==="dark"||(s!=="light"&&prefersDark);document.documentElement.classList.toggle("dark",d);document.documentElement.dataset.theme=d?"dark":"light";document.documentElement.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const showPreviewDevSwitch = isPreviewDevModeAllowed();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${archivoBlack.variable} ${spaceMono.variable} ${plusJakartaSans.variable} antialiased font-sans bg-background text-foreground selection:bg-[#FFE600] selection:text-black`}
      >
        {children}
        {showPreviewDevSwitch ? <DevPreviewFloatingSwitch /> : null}
      </body>
    </html>
  );
}
