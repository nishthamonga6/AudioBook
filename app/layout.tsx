import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans, Newsreader } from "next/font/google";
import { AppSetup } from "@/components/AppSetup";
import { SPLASH, splashFile } from "@/lib/splash";
import "./globals.css";

const ui = Instrument_Sans({ subsets: ["latin"], variable: "--font-ui" });
const head = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-head" });
const book = Newsreader({ subsets: ["latin"], variable: "--font-book", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "VoxBook", template: "%s · VoxBook" },
  description: "Turn your files into audiobooks with a different voice for every speaker.",
  appleWebApp: {
    title: "VoxBook",
    statusBarStyle: "black",
    startupImage: SPLASH.map((s) => ({ url: splashFile(s), media: `(device-width: ${s[0]}px) and (device-height: ${s[1]}px) and (-webkit-device-pixel-ratio: ${s[2]}) and (orientation: portrait)` })),
  },
  other: { "apple-mobile-web-app-capable": "yes" }, // older iPhones only know this name
  formatDetection: { telephone: false },
};
export const viewport: Viewport = { themeColor: "#101114", colorScheme: "dark", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${head.variable} ${book.variable}`}>
      <body className="min-h-dvh">
        {children}
        <AppSetup />
      </body>
    </html>
  );
}
