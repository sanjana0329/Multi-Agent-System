import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Source_Serif_4 } from "next/font/google";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { SiteHeader } from "@/components/shell/SiteHeader";
import { themeScript } from "@/lib/theme";
import "./globals.css";

/** Everything Kyudo writes: titles, agenda lines, e-mails, facts, margin notes. */
const serif = Source_Serif_4({
  variable: "--font-serif",
  subsets: ["latin", "latin-ext"],
  axes: ["opsz"],
  style: ["normal", "italic"],
  display: "swap",
});
/** The interface: navigation, buttons, states, small print. */
const sans = IBM_Plex_Sans({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Kyudo", template: "%s · Kyudo" },
  description:
    "Kyudo turns a research group's goal into a sourced plan: agents read GitLab, arXiv and calendars, and nothing is sent without approval.",
  applicationName: "Kyudo",
  robots: { index: false, follow: false },
  openGraph: {
    title: "Kyudo – the research agent",
    description: "Goals in, sourced drafts out. Every line shows where it came from.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#fafaf7",
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The theme script may add "dark" before React wakes up; that one difference is expected.
    <html lang="en" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        {/* Puts a saved dark theme back before the first paint, so the page never flashes white. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex min-h-dvh flex-col bg-canvas font-body text-graphite antialiased">
        <SiteHeader />
        <div id="content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
          {children}
        </div>
        <SiteFooter />
      </body>
    </html>
  );
}
