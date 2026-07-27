import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Relay",
  description: "Relay — a focused messaging demo with mocked verification",
};



export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="light" className="h-full" suppressHydrationWarning>
      <body className="h-full" style={{ overflow: "hidden", fontFamily: "var(--font)" }} suppressHydrationWarning>
        {children}
      </body>
    </html>

  );
}
