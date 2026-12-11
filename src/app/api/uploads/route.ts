import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UploadRecord } from "@/types/database";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("uploads")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    if (error) {
      return NextResponse.json(
        { error: "Failed to load upload history." },
        { status: 500 },
      );
    }

    return NextResponse.json({ uploads: (data ?? []) as UploadRecord[] });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load uploads.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
