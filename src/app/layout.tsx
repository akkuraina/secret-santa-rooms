import type { Metadata, Viewport } from "next";
import { Caveat, Fredoka } from "next/font/google";
import { Snow } from "@/components/Snow";
import { StringLights } from "@/components/StringLights";
import "./globals.css";

const fredoka = Fredoka({ variable: "--font-fredoka", subsets: ["latin"] });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Secret Santa Rooms",
  description: "Draw names with friends. Nobody, not even the server, can see who got whom.",
};

export const viewport: Viewport = {
  themeColor: "#b3202a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${fredoka.variable} ${caveat.variable} h-full antialiased`}>
      <body className="relative min-h-full overflow-x-hidden font-sans">
        <Snow />
        <StringLights />
        <main className="relative z-10 mx-auto flex w-full max-w-md flex-col px-4 pt-14 pb-16">{children}</main>
      </body>
    </html>
  );
}
