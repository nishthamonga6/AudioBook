import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans, Newsreader } from "next/font/google";
import "./globals.css";

const ui = Instrument_Sans({ subsets: ["latin"], variable: "--font-ui" });
const head = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-head" });
const book = Newsreader({ subsets: ["latin"], variable: "--font-book", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "VoxBook", template: "%s · VoxBook" },
  description: "Turn your files into audiobooks with a different voice for every speaker.",
};
export const viewport: Viewport = { themeColor: "#101114", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${head.variable} ${book.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
