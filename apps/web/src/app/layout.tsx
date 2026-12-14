import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Decision Council OS",
  description: "Decision Quality Platform — M2 Architect",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
