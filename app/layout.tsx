import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VoiceSense - Live Meeting Translation & Terjemahan Lirik AI",
  description:
    "Asisten AI untuk menerjemahkan percakapan meeting Mandarin secara otomatis dan real-time, lengkap dengan ringkasan rapat, serta ruang baca terjemahan lirik lagu.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Defaults to the signature warm linen theme unless the user explicitly chose dark mode.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("voicesense-theme")||localStorage.getItem("songsense-theme");document.documentElement.dataset.theme=(t==="dark"||t==="light")?t:"light";}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
