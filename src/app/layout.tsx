import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { ReduxProvider } from "@/components/providers/ReduxProvider";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mofinn | Payments Built for Modern Merchants",
  description:
    "Mofinn helps merchants deliver seamless, secure global payment experiences, local payment methods, wallets, and real-time API settlement.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="font-sans antialiased text-slate-900">
        <ReduxProvider>{children}</ReduxProvider>
      </body>
    </html>
  );
}
