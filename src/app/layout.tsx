import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import { Header } from "@/components/header";
import { MotionProvider } from "@/components/motion";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], variable: "--font-bricolage", display: "swap" });
const sans = Public_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-public-sans", display: "swap" });

const description = "Search open internships in India, collected from company job boards and Himalayas. Filter by location, remote, skills and date, then apply at the source.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: "Internship Finder India", template: "%s | Internship Finder" },
  description,
  openGraph: { title: "Internship Finder", description, type: "website" },
};
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#0b2239" }, { media: "(prefers-color-scheme: dark)", color: "#0e2740" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body className="flex min-h-dvh flex-col font-sans text-base leading-relaxed">
        <a href="#main" className="sr-only z-50 rounded-md bg-marker px-4 py-2 font-semibold text-on-marker focus:not-sr-only focus:absolute focus:top-3 focus:left-3">
          Skip to content
        </a>
        <MotionProvider>
          <Header />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">{children}</main>
        </MotionProvider>
        <footer className="mt-20 border-t border-line">
          <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-muted-foreground sm:px-6">
            <p className="max-w-prose">
              Postings come from public job boards and Himalayas, and belong to the companies that wrote them.
              This is an independent student project, not affiliated with any of them.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
