"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity } from "lucide-react";
import { TimezoneSelect } from "@/components/profile/TimezoneSelect";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getAppUrl, getPublicSupabaseEnv } from "@/lib/env";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function SignupPage() {
  const router = useRouter();
  const { configured } = getPublicSupabaseEnv();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!configured) {
      setError(
        "Supabase environment variables are missing in .env.local. Check README.md to configure them.",
      );
      return;
    }

    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${getAppUrl()}/auth/callback`,
          data: {
            name: name.trim(),
            timezone,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      if (data.session) {
        router.push("/profile");
        router.refresh();
        return;
      }

      setConfirmationSent(true);
    } catch {
      setError("Unable to create your account right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-xl font-bold text-slate-900"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            <span>TaskPulse</span>
          </Link>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Set your timezone and start tracking daily work.
          </p>
        </div>

        <Card>
          <CardContent>
            {!configured && (
              <Alert variant="warning" title="Setup required" className="mb-5">
                Add your Supabase URL and anon key to <code>.env.local</code>{" "}
                before signing up.
              </Alert>
            )}

            {error && (
              <Alert variant="error" className="mb-5">
                {error}
              </Alert>
            )}

            {confirmationSent ? (
              <Alert variant="success" title="Check your inbox">
                We sent a confirmation link to <strong>{email}</strong>. Click
                the link to activate your account and log in.
              </Alert>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <Input
                  label="Full name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Aarav Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  disabled={loading}
                />

                <Input
                  label="Email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={loading}
                />

                <Input
                  label="Password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  disabled={loading}
                />

                <TimezoneSelect
                  value={timezone}
                  onChange={setTimezone}
                  disabled={loading}
                  hint="Defaults to Asia/Kolkata. You can change this anytime in Profile."
                />

                <Button type="submit" loading={loading} className="w-full">
                  Create account
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <p className="text-center text-sm text-slate-600">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-indigo-600 hover:text-indigo-700"
          >
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
