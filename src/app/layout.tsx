import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TaskPulse — Personal Reminders & Streak Tracker",
  description:
    "Upload any schedule, receive server-side email reminders, track daily streaks, and stay accountable with your AI coach.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 flex flex-col">
        {children}
      </body>
    </html>
  );
}
