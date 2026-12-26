import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { getSupabaseAdmin } from "@/lib/supabase";
import { withGeminiRetry, formatGeminiRouteError } from "@/lib/gemini-retry";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const { dossierId, refId, productName, rawText } = await req.json();
    if (!rawText) {
      return NextResponse.json(
        { error: "Rejection notice text is required" },
        { status: 400 },
      );
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const res = await withGeminiRetry(() =>
      ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `You are a Dubai Municipality Montaji regulatory affairs specialist. Analyze the following official amendment/rejection comment under DM-HSD-GU116-CPCP2 V2.1, GSO 1943:2024, and MoIAT ECAS rules. Map each root cause to an exact clause, list synchronized dossier fixes, and write a formal clause-by-clause rebuttal letter to CPSS, Health & Safety Department, Dubai Municipality.

Ref ID: ${refId || "DM-REJ-CUSTOM"}
Product: ${productName || "Cosmetic Product"}
Notice Text: ${rawText}`,
            },
          ],
        },
      ],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rootCauses: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  code: { type: Type.STRING },
                  title: { type: Type.STRING },
                  clause: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ["code", "title", "clause", "detail"],
              },
            },
            syncedChanges: { type: Type.ARRAY, items: { type: Type.STRING } },
            rebuttalLetter: { type: Type.STRING },
          },
          required: ["rootCauses", "syncedChanges", "rebuttalLetter"],
        },
      },
    }),
    );

    const result = JSON.parse(res.text || "{}");

    const supabase = getSupabaseAdmin();
    const payloadHash =
      "sha256:" +
      crypto.createHash("sha256").update(rawText).digest("hex").slice(0, 16);

    const { data: auditLog } = await supabase
      .from("audit_logs")
      .insert({
        dossier_id: dossierId || null,
        actor: "Rejection-Recovery Agent",
        action: `Mapped ${result.rootCauses?.length || 0} root causes & generated CPSS rebuttal for ${refId || "Notice"}`,
        payload_hash: payloadHash,
      })
      .select("*")
      .single();

    return NextResponse.json({ ...result, auditLog });
  } catch (err: unknown) {
    const { message, status } = formatGeminiRouteError(
      err,
      "Rejection analysis failed",
    );
    return NextResponse.json({ error: message }, { status });
  }
}
