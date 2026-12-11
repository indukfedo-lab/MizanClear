import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { Resend } from "resend";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  try {
    const { dossierId, toEmail, subject, bodyText, approverName } = await req.json();
    if (!toEmail || !subject || !bodyText) {
      return NextResponse.json({ error: "Missing email fields" }, { status: 400 });
    }

    const resend = new Resend(process.env.RESEND_API_KEY!);
    const { data: mailData, error: mailErr } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "MizanClear <onboarding@resend.dev>",
      to: [toEmail],
      subject,
      text: bodyText,
    });

    if (mailErr) {
      return NextResponse.json({ error: mailErr.message }, { status: 502 });
    }

    const payloadHash =
      "sha256:" +
      crypto
        .createHash("sha256")
        .update(JSON.stringify({ dossierId, toEmail, subject, messageId: mailData?.id }))
        .digest("hex")
        .slice(0, 16);

    const supabase = getSupabaseAdmin();
    const { data: auditLog, error: logErr } = await supabase
      .from("audit_logs")
      .insert({
        dossier_id: dossierId || null,
        actor: `HITL Gate (${approverName || "Authorized User"})`,
        action: `Dispatched real supplier remediation email to ${toEmail} (Resend ID: ${mailData?.id})`,
        payload_hash: payloadHash,
        metadata: { resend_id: mailData?.id, to: toEmail, subject },
      })
      .select("*")
      .single();

    if (logErr) throw logErr;

    return NextResponse.json({ sent: true, messageId: mailData?.id, auditLog });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Email dispatch failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}