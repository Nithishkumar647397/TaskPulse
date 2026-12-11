import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sweepExpiredTempFiles } from "@/lib/uploads/temp-file";
import { cancelUploadSchema } from "@/lib/validations/upload";

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = cancelUploadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid upload ID." },
        { status: 400 },
      );
    }

    await supabase
      .from("uploads")
      .update({ status: "cancelled" })
      .eq("id", parsed.data.uploadId)
      .eq("user_id", user.id)
      .in("status", ["pending", "processing", "review", "extracted"]);

    await sweepExpiredTempFiles();

    return NextResponse.json({ cancelled: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to cancel upload.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
