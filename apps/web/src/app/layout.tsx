import type { Metadata } from "next";
import "./globals.css";
import { ReviewReminderBanner } from "@/components/review-reminder-banner";

export const metadata: Metadata = {
  title: "Decision Council OS",
  description: "Decision Quality Platform — M2 Architect",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ReviewReminderBanner />
        {children}
      </body>
    </html>
  );
}
