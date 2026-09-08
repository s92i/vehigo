import "leaflet/dist/leaflet.css";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Provider from "@/lib/Provider";
import ReduxProvider from "@/redux/ReduxProvider";
import SessionUserSync from "@/features/auth/components/SessionUserSync";
import SocketConnection from "@/lib/SocketConnection";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Vehigo — Fast & Easy Vehicle Booking",
  description:
    "Book cars and other vehicles quickly with Vehigo. Explore available vehicles, compare options, manage reservations, and enjoy a smooth, secure booking experience.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Provider>
          <ReduxProvider>
            <SessionUserSync />
            <SocketConnection />
            {children}
          </ReduxProvider>
        </Provider>
      </body>
    </html>
  );
}
