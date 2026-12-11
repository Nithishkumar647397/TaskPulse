import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Flame,
  MailCheck,
  Upload,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Alert } from "@/components/ui/Alert";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { configured } = getPublicSupabaseEnv();
  let isAuthenticated = false;

  if (configured) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    } catch {
      isAuthenticated = false;
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar isAuthenticated={isAuthenticated} />

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          {!configured && (
            <div className="mb-10">
              <Alert variant="warning" title="Supabase environment keys needed">
                Add <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
                <code>SUPABASE_SERVICE_ROLE_KEY</code> to{" "}
                <code>.env.local</code> before signing up or logging in.
              </Alert>
            </div>
          )}

          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
              Personal Reminder & Streak Platform
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Turn any schedule into{" "}
              <span className="text-indigo-600">finished work</span>
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              Upload your daily or weekly plan in Excel, CSV, PDF, image, or plain
              text. TaskPulse extracts your tasks for review, emails timely
              server-side reminders with one-click completion links, tracks your
              daily streak, and keeps you moving with an honest AI coach.
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              {isAuthenticated ? (
                <Link
                  href="/dashboard"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-indigo-700 sm:w-auto"
                >
                  Open Dashboard
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/signup"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-indigo-700 sm:w-auto"
                  >
                    Create free account
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-6 py-3 text-base font-medium text-slate-700 shadow-xs hover:bg-slate-50 sm:w-auto"
                  >
                    Log in
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <FeatureCard
              icon={Upload}
              title="Upload any format"
              description="Import Excel, CSV, PDF, screenshots, or pasted notes. Review and edit every row before saving."
            />
            <FeatureCard
              icon={MailCheck}
              title="Server-side reminders"
              description="Receive clean emails in your timezone with a secure one-click completion button—no open tab needed."
            />
            <FeatureCard
              icon={Flame}
              title="Daily streak tracker"
              description="Build momentum with daily streaks, an activity heatmap, and weekly completion trends."
            />
            <FeatureCard
              icon={Bot}
              title="Direct AI coach"
              description="Get an honest, focused nudge based on what you finished, what you missed, and what matters today."
            />
          </div>

          <div className="mt-14 rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
            <h2 className="text-lg font-semibold text-slate-900">
              Built for reliability & privacy
            </h2>
            <div className="mt-4 grid gap-4 text-sm text-slate-600 sm:grid-cols-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>
                  Row Level Security on every table so your tasks stay strictly
                  yours.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>
                  Scanner-safe completion links require an explicit button click
                  (POST) before marking done.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>
                  UTC storage with automatic conversion to your profile timezone.
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        TaskPulse &middot; Personal Reminder &amp; Progress Platform
      </footer>
    </div>
  );
}

interface FeatureCardProps {
  icon: typeof Upload;
  title: string;
  description: string;
}

function FeatureCard({ icon: Icon, title, description }: FeatureCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        {description}
      </p>
    </div>
  );
}
