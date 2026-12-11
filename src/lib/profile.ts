import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidTimezone } from "@/lib/timezone";
import type { Profile } from "@/types/database";

export interface AuthenticatedProfileResult {
  userId: string;
  email: string;
  profile: Profile | null;
  error: string | null;
}

export async function getAuthenticatedProfile(): Promise<AuthenticatedProfileResult | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: existing, error: fetchError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();

  if (fetchError) {
    return {
      userId: user.id,
      email: user.email ?? "",
      profile: null,
      error: "Could not load your profile from Supabase.",
    };
  }

  if (existing) {
    return {
      userId: user.id,
      email: user.email ?? existing.email,
      profile: existing,
      error: null,
    };
  }

  const fallbackName =
    typeof user.user_metadata?.name === "string" ? user.user_metadata.name : "";
  const fallbackTimezone =
    typeof user.user_metadata?.timezone === "string" &&
    isValidTimezone(user.user_metadata.timezone)
      ? user.user_metadata.timezone
      : DEFAULT_TIMEZONE;

  const { data: created, error: insertError } = await supabase
    .from("profiles")
    .insert({
      id: user.id,
      name: fallbackName,
      email: user.email ?? "",
      timezone: fallbackTimezone,
    })
    .select("*")
    .single<Profile>();

  if (insertError) {
    return {
      userId: user.id,
      email: user.email ?? "",
      profile: null,
      error: "Could not initialize your profile row.",
    };
  }

  return {
    userId: user.id,
    email: user.email ?? created.email,
    profile: created,
    error: null,
  };
}
