import { NextResponse } from "next/server";
import { checkAllExternalApisHealth } from "@/lib/external-apis";

export async function GET() {
  const status = await checkAllExternalApisHealth();
  return NextResponse.json(status);
}