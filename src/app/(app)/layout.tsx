import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getPublicSupabaseEnv } from "@/lib/env";
import { getAuthenticatedProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { configured } = getPublicSupabaseEnv();
  if (!configured) {
    redirect("/login");
  }

  const authResult = await getAuthenticatedProfile();
  if (!authResult) {
    redirect("/login");
  }

  return (
    <AppShell
      userEmail={authResult.email}
      userName={authResult.profile?.name ?? ""}
    >
      {children}
    </AppShell>
  );
}
