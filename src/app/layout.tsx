import type { Metadata, Viewport } from "next";
import { Hind_Siliguri, IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const uiSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-ui",
  display: "swap",
});

const bangla = Hind_Siliguri({
  subsets: ["bengali"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bangla",
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "রংধনু ছাত্রাবাস · Rangdhanu Hostel", template: "%s · Rangdhanu Hostel" },
  description: "Hostel management and accounting for Rangdhanu Chatrabash",
  applicationName: "Rangdhanu Hostel",
};

/** Phone browser bar in the colour of the top bar. */
export const viewport: Viewport = { themeColor: "#101418" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${uiSans.variable} ${bangla.variable} ${plexMono.variable} font-sans antialiased`}>
        {children}
      </body>
    </html>
  );
}
