import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GeistSans } from "geist/font/sans";
import { GeistPixelSquare } from "geist/font/pixel/square";
import { Toaster } from "@/components/ui/toaster";
import "./globals.css";

/**
 * Fonts as CSS variables (globals.css maps them to font-sans / font-pixel / font-script):
 * Geist (variable, light weights for words), Geist Pixel Square (numbers, timers, codes) and
 * Great Vibes (the one pink script word per heading; OFL, licence in public/fonts).
 */
const greatVibes = localFont({
  src: "../../public/fonts/GreatVibes-400.woff2",
  variable: "--font-great-vibes",
  weight: "400",
  display: "swap",
  fallback: ["Apple Chancery", "cursive"],
});

export const metadata: Metadata = {
  title: {
    default: "AI Imposter — BeachHack'27",
    template: "%s · AI Imposter",
  },
  description: "Spot the AI image. The live quiz of BeachHack'27.",
  applicationName: "AI Imposter",
  // Game pages are private rooms, not content to index.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistPixelSquare.variable} ${greatVibes.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-ground font-sans text-ink">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
