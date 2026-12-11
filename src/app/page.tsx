import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  MailCheck,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { Alert } from "@/components/ui/Alert";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { configured } = getPublicSupabaseEnv();

  if (configured) {
    let signedIn = false;
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      signedIn = Boolean(user);
    } catch {
      signedIn = false;
    }

    if (signedIn) {
      redirect("/dashboard");
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Navbar isAuthenticated={false} />

      <main id="main-content" className="flex-1">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-14 sm:px-6 sm:pt-20 sm:pb-20">
          {!configured && (
            <div className="mb-8">
              <Alert variant="warning" title="Supabase environment keys needed">
                Add <code>NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, and{" "}
                <code>SUPABASE_SERVICE_ROLE_KEY</code> to{" "}
                <code>.env.local</code> before signing up or logging in.
              </Alert>
            </div>
          )}

          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 text-center lg:text-left">
              <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Personal Reminder &amp; Streak Platform
              </span>
              <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
                Turn any schedule into{" "}
                <span className="text-indigo-600">finished work</span>
              </h1>
              <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
                Upload your schedule in any format, receive server-side email
                reminders with one-click completion links, and stay consistent
                with daily streaks and an honest AI coach.
              </p>

              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row lg:justify-start sm:justify-center">
                <Link
                  href="/signup"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-base font-medium text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
                >
                  Create free account
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-6 py-3 text-base font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 sm:w-auto"
                >
                  Log in
                </Link>
              </div>
            </div>

            {/* Component-built Screenshot Mockup */}
            <div className="lg:col-span-6" aria-hidden="true">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:p-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  </div>
                  <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                    TaskPulse · Today
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                    <Flame className="h-3 w-3" />7 days
                  </span>
                </div>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-emerald-600 text-white">
                        <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                      </span>
                      <span className="truncate text-xs font-medium text-slate-400 line-through">
                        Morning standup &amp; triage
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      9:30 AM
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/40 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-5 w-5 shrink-0 rounded border-2 border-indigo-500 bg-white" />
                      <span className="truncate text-xs font-semibold text-slate-900">
                        Finish weekly sprint report
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-700 shrink-0">
                      <Clock className="h-3 w-3" />
                      4:00 PM
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-5 w-5 shrink-0 rounded border border-slate-300 bg-white" />
                      <span className="truncate text-xs font-medium text-slate-800">
                        Evening 5k run
                      </span>
                    </div>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 shrink-0">
                      Daily
                    </span>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-800">
                    <Bot className="h-4 w-4" />
                    <span>AI Coach · Finish 2 tasks to lock Day 8</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700">
                    You&apos;re 1/3 done today. Knock out &ldquo;Finish weekly
                    sprint report&rdquo; before 4:00 PM so your evening run
                    stays stress-free.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3-Step How It Works */}
        <section
          aria-labelledby="how-it-works-heading"
          className="border-y border-slate-200 bg-white py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2
                id="how-it-works-heading"
                className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              >
                How TaskPulse works
              </h2>
              <p className="mt-2 text-sm text-slate-600 sm:text-base">
                Three steps from messy schedule to consistent follow-through.
              </p>
            </div>

            <div className="mt-10 grid gap-6 md:grid-cols-3">
              <StepCard
                step="1"
                icon={Upload}
                title="Upload your schedule"
                description="Drop an Excel sheet, CSV, PDF, timetable photo, or pasted notes. Review and edit every extracted row before anything is saved."
              />
              <StepCard
                step="2"
                icon={MailCheck}
                title="Get timely reminders"
                description="Server-side reminders arrive in your inbox in your timezone with a scanner-safe button to mark tasks done in one click."
              />
              <StepCard
                step="3"
                icon={Flame}
                title="Build real streaks"
                description="Track all-or-nothing daily streaks, 80%+ weekly streaks, recurring task chains, a 12-week heatmap, and honest AI coaching."
              />
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <FeatureCard
              icon={Upload}
              title="Mandatory review screen"
              description="AI never writes blindly to your calendar. Fix missing times, skip duplicates, or tweak recurrence first."
            />
            <FeatureCard
              icon={ShieldCheck}
              title="Scanner-safe email links"
              description="Email security bots never trigger accidental completions. Tasks finish only when you click Confirm."
            />
            <FeatureCard
              icon={Flame}
              title="Timezone-accurate streaks"
              description="Every day boundary and late-completion check runs in your profile timezone—never raw server UTC."
            />
            <FeatureCard
              icon={Bot}
              title="No-fluff AI Coach"
              description="Direct daily focus from your real completion stats and missed work, with rule-based fallback built in."
            />
          </div>

          <div className="mt-10 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="grid gap-4 text-sm text-slate-700 sm:grid-cols-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>
                  Row Level Security on every Supabase table isolates your
                  tasks.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>
                  Reminders run strictly on the server—no open browser tab
                  needed.
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
                <span>
                  Accessible on 360px mobile screens and keyboard-only
                  navigation.
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 px-4 text-center text-xs text-slate-600">
        <div className="mx-auto max-w-4xl space-y-1.5">
          <p className="font-semibold text-slate-800">
            TaskPulse &middot; Personal Reminder &amp; Progress Platform
          </p>
          <p>
            Privacy notice: Uploaded files are deleted immediately after
            processing; schedule text and documents are sent to Google&apos;s
            Gemini API solely for task extraction and personal coaching.
          </p>
        </div>
      </footer>
    </div>
  );
}

interface StepCardProps {
  step: string;
  icon: typeof Upload;
  title: string;
  description: string;
}

function StepCard({ step, icon: Icon, title, description }: StepCardProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
      <div className="flex items-center justify-between">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
          Step {step}
        </span>
      </div>
      <h3 className="mt-4 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        {description}
      </p>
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
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3.5 text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        {description}
      </p>
    </div>
  );
}
