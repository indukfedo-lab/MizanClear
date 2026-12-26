import { NextResponse } from "next/server";
import { checkAllExternalApisHealth } from "@/lib/external-apis";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET() {
  const [status, supabaseStatus] = await Promise.all([
    checkAllExternalApisHealth(),
    (async (): Promise<"LIVE" | "ERROR"> => {
      try {
        const { error } = await getSupabaseAdmin()
          .from("regulatory_rules")
          .select("id")
          .limit(1);
        return error ? "ERROR" : "LIVE";
      } catch {
        return "ERROR";
      }
    })(),
  ]);
  return NextResponse.json({ ...status, supabase: supabaseStatus });
}