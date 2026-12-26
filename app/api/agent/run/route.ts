import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { getSupabaseAdmin } from "@/lib/supabase";
import { runDeterministicAudit, ExtractedDossier } from "@/lib/rule-engine";
import { withGeminiRetry, formatGeminiRouteError } from "@/lib/gemini-retry";

export const maxDuration = 60;

function unpackCoaIngredients(
  rawIngredients: { name: string; percentage: number }[] | undefined,
): { name: string; percentage: number }[] {
  if (!Array.isArray(rawIngredients)) return [];

  const result: { name: string; percentage: number }[] = [];
  const seen = new Map<string, number>();

  const addEntry = (rawName: string, pct: number) => {
    const cleanName = rawName.trim().replace(/^[-•*]\s*/, "");
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    const numericPct = Number.isFinite(pct) ? pct : 0;
    const existingIdx = seen.get(key);
    if (existingIdx !== undefined) {
      if (numericPct > result[existingIdx].percentage) {
        result[existingIdx].percentage = numericPct;
      }
      return;
    }
    seen.set(key, result.length);
    result.push({ name: cleanName, percentage: numericPct });
  };

  for (const item of rawIngredients) {
    if (!item || typeof item.name !== "string") continue;
    const trimmed = item.name.trim();
    if (!trimmed) continue;

    const parenMatch = trimmed.match(/^([^(]+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch) {
      const baseName = parenMatch[1].trim();
      const innerRaw = parenMatch[2].trim();
      const hasContainsPrefix = /^(?:contains?|including|incl\.?)\b/i.test(
        innerRaw,
      );
      const hasMultipleItems = /[,;]/.test(innerRaw);
      const hasPercent = /\d+(?:\.\d+)?\s*%/.test(innerRaw);

      if (hasContainsPrefix || hasMultipleItems || hasPercent) {
        addEntry(baseName, Number(item.percentage));
        const stripped = innerRaw
          .replace(/^(?:contains?|including|incl\.?)\s*:?\s*/i, "")
          .trim();
        for (const chunk of stripped.split(/[,;]+/)) {
          const part = chunk.trim();
          if (!part) continue;
          const trailingPct = part.match(/^(.+?)[:\s]+(\d+(?:\.\d+)?)\s*%$/);
          const leadingPct = part.match(/^(\d+(?:\.\d+)?)\s*%\s+(.+)$/);
          if (trailingPct) {
            addEntry(trailingPct[1], parseFloat(trailingPct[2]));
          } else if (leadingPct) {
            addEntry(leadingPct[2], parseFloat(leadingPct[1]));
          } else {
            addEntry(part, Number(item.percentage));
          }
        }
        continue;
      }
    }

    addEntry(trimmed, Number(item.percentage));
  }

  return result;
}

export async function POST(req: NextRequest) {
  try {
    const { dossierId, activeSlotIds } = await req.json();
    if (!dossierId) {
      return NextResponse.json(
        { error: "dossierId is required" },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: files, error: fErr } = await supabase
      .from("dossier_files")
      .select("*")
      .eq("dossier_id", dossierId);

    if (fErr || !files || files.length === 0) {
      return NextResponse.json(
        { error: "No uploaded files found for this dossier" },
        { status: 400 },
      );
    }

    const activeFiles =
      Array.isArray(activeSlotIds) && activeSlotIds.length > 0
        ? files.filter((f) => activeSlotIds.includes(f.slot_id))
        : files;

    if (activeFiles.length === 0) {
      return NextResponse.json(
        { error: "No active uploaded files found for this dossier" },
        { status: 400 },
      );
    }

    // 1. Unduh seluruh file PDF/PNG asli dari Supabase Storage untuk dikirim ke Gemini Multimodal
    const fileMap: Record<string, string> = {};
    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [
      {
        text: `You are a UAE cosmetic regulatory document extractor. Extract structured facts STRICTLY from the attached cosmetic pre-clearance documents (Packaging Artwork, CoA/Formula, Free Sale Certificate, Halal Certificate, UAE Trade License).
RULES:
- Do NOT invent, guess, or assume any values not explicitly present in the attached files. Return empty string "", null, or [] for any field not declared in the uploaded documents.
- For coaIngredients: extract every ingredient and its numeric percentage from any CoA/formula document, AND unpack all sub-ingredients listed inside parentheses into separate entries (for example, if a document lists "Parfum: 1.00% (contains Linalyl Acetate 0.04%, Pinene 0.02%, Vanillin 0.015%)", output Parfum at 1.0 AND separate entries for Linalyl Acetate at 0.04, Pinene at 0.02, and Vanillin at 0.015). If no CoA or quantitative formula is attached, return [].
- For labelIngredients: extract all INCI ingredients explicitly printed on the packaging artwork (including any sub-ingredients or fragrance allergens listed inside parentheses). If no INCI list is present on the artwork, return [].
- Translate productName into natural Arabic for productNameAr ONLY if productName is present in the documents; otherwise return "".`,
      },
    ];

    for (const f of activeFiles) {
      fileMap[f.slot_id] = f.file_name;
      const { data: blob, error: dlErr } = await supabase.storage
        .from("dossiers")
        .download(f.storage_path);
      if (dlErr || !blob) throw new Error(`Cannot download ${f.storage_path}`);

      const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
      parts.push({
        text: `--- SLOT: ${f.slot_id.toUpperCase()} (${f.file_name}) ---`,
      });
      parts.push({
        inlineData: {
          mimeType: f.mime_type || "application/pdf",
          data: base64,
        },
      });
    }

    // 2. Ekstraksi Multimodal Terstruktur via Gemini 3.5 Flash-Lite
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const extractionRes = await withGeminiRetry(() =>
      ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [{ role: "user", parts }],
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            productName: { type: Type.STRING },
            productNameAr: { type: Type.STRING },
            categoryType: { type: Type.STRING },
            netVolume: { type: Type.STRING },
            pao: { type: Type.STRING },
            batchNumber: { type: Type.STRING },
            expiryDate: { type: Type.STRING },
            countryOfOrigin: { type: Type.STRING },
            manufacturerName: { type: Type.STRING },
            manufacturerAddressCoa: { type: Type.STRING },
            manufacturerAddressFsc: { type: Type.STRING },
            importerName: { type: Type.STRING },
            hasArabicLabel: { type: Type.BOOLEAN },
            hasAhaSunburnAlert: { type: Type.BOOLEAN },
            claimsDetected: { type: Type.ARRAY, items: { type: Type.STRING } },
            labelIngredients: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            coaIngredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  percentage: { type: Type.NUMBER },
                },
                required: ["name", "percentage"],
              },
            },
            measuredPh: { type: Type.NUMBER, nullable: true },
            coaIssueDate: { type: Type.STRING, nullable: true },
            fscHasApostille: { type: Type.BOOLEAN },
            hasHalalClaimOnPack: { type: Type.BOOLEAN },
            halalIssuerName: { type: Type.STRING, nullable: true },
            halalExpiryDate: { type: Type.STRING, nullable: true },
            tradeLicenseNumber: { type: Type.STRING, nullable: true },
            tradeLicenseActivities: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            "productName",
            "productNameAr",
            "coaIngredients",
            "claimsDetected",
          ],
        },
      },
    }),
    );

    const parsed = JSON.parse(
      extractionRes.text || "{}",
    ) as Partial<ExtractedDossier>;

    const extracted: ExtractedDossier = {
      productName: parsed.productName?.trim() || "",
      productNameAr: parsed.productNameAr?.trim() || "",
      categoryType: /rinse/i.test(parsed.categoryType || "")
        ? "rinse-off"
        : "leave-on",
      netVolume: parsed.netVolume?.trim() || "",
      pao: parsed.pao?.trim() || "",
      batchNumber: parsed.batchNumber?.trim() || "",
      expiryDate: parsed.expiryDate?.trim() || "",
      countryOfOrigin: (parsed.countryOfOrigin?.trim() || "")
        .replace(/^made\s+in\s+/i, "")
        .trim(),
      manufacturerName: parsed.manufacturerName?.trim() || "",
      manufacturerAddressCoa: parsed.manufacturerAddressCoa?.trim() || "",
      manufacturerAddressFsc: parsed.manufacturerAddressFsc?.trim() || "",
      importerName: parsed.importerName?.trim() || "",
      hasArabicLabel: Boolean(parsed.hasArabicLabel),
      hasAhaSunburnAlert: Boolean(parsed.hasAhaSunburnAlert),
      claimsDetected: Array.isArray(parsed.claimsDetected)
        ? parsed.claimsDetected.map((c) => String(c).trim()).filter(Boolean)
        : [],
      labelIngredients: Array.isArray(parsed.labelIngredients)
        ? parsed.labelIngredients.map((i) => String(i).trim()).filter(Boolean)
        : [],
      coaIngredients: unpackCoaIngredients(parsed.coaIngredients),
      measuredPh:
        typeof parsed.measuredPh === "number" ? parsed.measuredPh : null,
      coaIssueDate: parsed.coaIssueDate?.trim() || null,
      fscHasApostille: Boolean(parsed.fscHasApostille),
      hasHalalClaimOnPack: Boolean(parsed.hasHalalClaimOnPack),
      halalIssuerName: parsed.halalIssuerName?.trim() || null,
      halalExpiryDate: parsed.halalExpiryDate?.trim() || null,
      tradeLicenseNumber: parsed.tradeLicenseNumber?.trim() || null,
      tradeLicenseActivities: Array.isArray(parsed.tradeLicenseActivities)
        ? parsed.tradeLicenseActivities
            .map((a) => String(a).trim())
            .filter(Boolean)
        : [],
    };

    // 3. Jalankan Rule Engine Deterministik + Live PubChem / MoIAT / DED
    const audit = await runDeterministicAudit(supabase, extracted, fileMap);

    // 4. Simpan hasil ke Supabase (dossiers, findings, audit_logs)
    await supabase.from("findings").delete().eq("dossier_id", dossierId);
    if (audit.findings.length > 0) {
      await supabase.from("findings").insert(
        audit.findings.map((f) => ({
          dossier_id: dossierId,
          code: f.code,
          severity: f.severity,
          issue: f.issue,
          source_doc: f.source_doc,
          citation: f.citation,
          recommended_fix: f.recommended_fix,
        })),
      );
    }

    await supabase
      .from("dossiers")
      .update({
        product_name: extracted.productName || "Uploaded Cosmetic Dossier",
        product_name_ar: extracted.productNameAr || null,
        country_of_origin: extracted.countryOfOrigin || null,
        net_volume: extracted.netVolume || null,
        pao: extracted.pao || null,
        status: "audited",
        compliance_score: audit.complianceScore,
        extracted_payload: extracted,
        agent_trace: audit.trace,
        updated_at: new Date().toISOString(),
      })
      .eq("id", dossierId);

    const payloadHash =
      "sha256:" +
      crypto
        .createHash("sha256")
        .update(
          JSON.stringify({
            dossierId,
            findings: audit.findings.length,
            ts: Date.now(),
          }),
        )
        .digest("hex")
        .slice(0, 16);

    const { data: newLog } = await supabase
      .from("audit_logs")
      .insert({
        dossier_id: dossierId,
        actor: "Autonomous Audit Engine",
        action: `Executed real 5-step audit on ${extracted.productName || "Uploaded Cosmetic Dossier"} (${audit.findings.length} findings)`,
        payload_hash: payloadHash,
      })
      .select("*")
      .single();

    return NextResponse.json({
      dossierId,
      extracted,
      trace: audit.trace,
      findings: audit.findings,
      complianceScore: audit.complianceScore,
      undeclaredAllergens: audit.undeclaredAllergens,
      matchedMedClaims: audit.matchedMedClaims,
      hasAha: audit.hasAha,
      auditLog: newLog,
    });
  } catch (err: unknown) {
    const { message, status } = formatGeminiRouteError(
      err,
      "Agent execution failed",
    );
    return NextResponse.json({ error: message }, { status });
  }
}
