import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import puppeteer from "puppeteer-core";
import chromium from "@sparticuz/chromium";
import { GoogleGenAI, Type } from "@google/genai";
import { getSupabaseAdmin } from "@/lib/supabase";
import { withGeminiRetry, formatGeminiRouteError } from "@/lib/gemini-retry";

export const maxDuration = 60;

function escapeHtml(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildStickerHtml(params: {
  productName: string;
  productNameAr: string;
  claimEn: string;
  claimAr: string;
  netVolume: string;
  inciEn: string;
  inciAr: string;
  includeAhaAlert: boolean;
  origin: string;
  batch: string;
  expiry: string;
  importer: string;
  pao: string;
}) {
  const productName = escapeHtml(
    params.productName || "Not declared on uploaded pack",
  );
  const productNameAr = escapeHtml(
    params.productNameAr || "غير مصرح به على العبوة",
  );
  const claimEn = params.claimEn?.trim()
    ? escapeHtml(params.claimEn.trim())
    : "";
  const claimAr = params.claimAr?.trim()
    ? escapeHtml(params.claimAr.trim())
    : "";
  const netVolumeEn = escapeHtml(
    params.netVolume || "Not declared on uploaded pack",
  );
  const netVolumeAr = escapeHtml(
    params.netVolume || "غير مصرح به على العبوة",
  );
  const inciEn = escapeHtml(
    params.inciEn || "Pending CoA / Not declared on uploaded pack",
  );
  const inciAr = escapeHtml(
    params.inciAr || "بانتظار شهادة التحليل CoA / غير مصرح به على العبوة",
  );
  const cleanedOrigin = (params.origin || "")
    .trim()
    .replace(/^made\s+in\s+/i, "")
    .trim();
  const originDisplay =
    cleanedOrigin &&
    cleanedOrigin.toLowerCase() !== "not declared on uploaded pack"
      ? `Made in ${escapeHtml(cleanedOrigin)}`
      : "Not declared on uploaded pack";
  const batch = escapeHtml(params.batch || "Not declared on uploaded pack");
  const expiry = escapeHtml(params.expiry || "Not declared on uploaded pack");
  const importer = escapeHtml(
    params.importer || "Pending UAE Importer Details",
  );
  const pao = escapeHtml(params.pao || "Not declared");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Noto+Sans+Arabic:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Inter', sans-serif; padding: 18px; background: #fff; color: #0f172a; }
    .sticker { border: 2px solid #0f172a; border-radius: 10px; padding: 16px; background: #fffdf9; width: 720px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 12px; }
    .col-ar { direction: rtl; font-family: 'Noto Sans Arabic', sans-serif; border-right: 1px solid #cbd5e1; padding-right: 14px; }
    h1 { font-size: 14px; font-weight: 700; margin-bottom: 6px; }
    p { font-size: 11px; line-height: 1.5; margin-bottom: 6px; }
    .alert { background: #fffbeb; border: 1px solid #fcd34d; border-radius: 6px; padding: 8px; font-size: 10px; line-height: 1.45; margin-top: 6px; }
    .footer { display: flex; justify-content: space-between; align-items: center; padding-top: 10px; font-size: 10.5px; }
  </style>
</head>
<body>
  <div class="sticker">
    <div class="grid">
      <div>
        <h1>${productName}</h1>
        ${claimEn ? `<p>${claimEn}</p>` : ""}
        <p><strong>Net Vol:</strong> ${netVolumeEn}</p>
        <p><strong>Ingredients (INCI):</strong> ${inciEn}</p>
        ${
          params.includeAhaAlert
            ? `<div class="alert"><strong>SUNBURN ALERT (AHA):</strong> This product contains an Alpha Hydroxy Acid (AHA) that may increase your skin's sensitivity to the sun. Use a sunscreen, wear protective clothing, and limit sun exposure while using this product and for a week afterwards. Avoid eye contact. Discontinue if irritation occurs.</div>`
            : ""
        }
      </div>
      <div class="col-ar" dir="rtl">
        <h1>${productNameAr}</h1>
        ${claimAr ? `<p>${claimAr}</p>` : ""}
        <p><strong>الحجم الصافي:</strong> ${netVolumeAr}</p>
        <p><strong>المكونات:</strong> ${inciAr}</p>
        ${
          params.includeAhaAlert
            ? `<div class="alert"><strong>تحذير من حروق الشمس (AHA):</strong> يحتوي هذا المنتج على حمض ألفا هيدروكسي الذي قد يزيد حساسية البشرة للشمس. استخدم واقياً للشمس، وارتدِ ملابس واقية، وقلل التعرض للشمس أثناء الاستخدام ولمدة أسبوع بعده. تجنب ملامسة العينين. أوقف الاستخدام عند حدوث تهيج.</div>`
            : ""
        }
      </div>
    </div>
    <div class="footer">
      <div>
        <div><strong>Origin:</strong> ${originDisplay}</div>
        <div><strong>Batch:</strong> ${batch} &bull; <strong>EXP:</strong> ${expiry} &bull; <strong>Importer:</strong> ${importer}</div>
      </div>
      <div style="font-weight:700;border:1.5px solid #0f172a;border-radius:6px;padding:4px 8px;">PAO: ${pao}</div>
    </div>
  </div>
</body>
</html>`;
}

export async function POST(req: NextRequest) {
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | null = null;
  try {
    const body = await req.json();
    const { dossierId, stickerData } = body;
    const html = buildStickerHtml(stickerData);

    // 1. Render HTML Arab–Inggris ke PDF asli & PNG asli via Chromium headless
    const executablePath =
      process.env.CHROME_EXECUTABLE_PATH || (await chromium.executablePath());

    browser = await puppeteer.launch({
      args: chromium.args,
      executablePath,
      headless: true,
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 780, height: 600, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);

    const pngBuffer = Buffer.from(
      await page.screenshot({ type: "png", fullPage: true }),
    );
    const pdfBuffer = Buffer.from(
      await page.pdf({
        format: "A5",
        landscape: true,
        printBackground: true,
        margin: { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
      }),
    );
    await browser.close();
    browser = null;

    // 2. Closed-Loop Visual Verifier: kirim PNG asli ke Gemini Vision
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const visionRes = await withGeminiRetry(() =>
      ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Inspect this rendered cosmetic compliance sticker image for Dubai Municipality (DM-HSD-GU116-CPCP2 V2.1) & GSO 1943:2024 compliance. Verify strictly from the image:
1. rtl: Arabic text renders right-to-left cleanly without disconnected/mojibake glyphs.
2. font: Arabic font size is visually equal to or larger than English font size (ratio >= 1.0).
3. dm14: Key mandatory fields (product name, volume, ingredients, origin, batch/expiry, importer, PAO, warnings) are clearly legible.
4. gso80: Fragrance allergens and AHA warnings (if present) appear in both English and Arabic.`,
            },
            {
              inlineData: {
                mimeType: "image/png",
                data: pngBuffer.toString("base64"),
              },
            },
          ],
        },
      ],
      config: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            rtl: { type: Type.BOOLEAN },
            font: { type: Type.BOOLEAN },
            dm14: { type: Type.BOOLEAN },
            gso80: { type: Type.BOOLEAN },
            notes: { type: Type.STRING },
          },
          required: ["rtl", "font", "dm14", "gso80", "notes"],
        },
      },
    }),
    );

    const checks = JSON.parse(visionRes.text || "{}");
    const allPassed = Boolean(
      checks.rtl && checks.font && checks.dm14 && checks.gso80,
    );

    // 3. Unggah PDF asli ke Supabase Storage + buat Signed Download URL + catat audit_logs
    const supabase = getSupabaseAdmin();
    const pdfPath = `stickers/${dossierId || "ad-hoc"}/MizanClear_Verified_Sticker.pdf`;
    await supabase.storage
      .from("dossiers")
      .upload(pdfPath, pdfBuffer, {
        contentType: "application/pdf",
        upsert: true,
      });

    const { data: signed } = await supabase.storage
      .from("dossiers")
      .createSignedUrl(pdfPath, 3600);

    const payloadHash =
      "sha256:" +
      crypto.createHash("sha256").update(pdfBuffer).digest("hex").slice(0, 16);

    const { data: auditLog } = await supabase
      .from("audit_logs")
      .insert({
        dossier_id: dossierId || null,
        actor: "Closed-Loop Visual Verifier (Gemini Vision)",
        action: `Rendered real RTL PDF & PNG; Vision check ${allPassed ? "PASSED (4/4)" : "FLAGGED"}: ${checks.notes}`,
        payload_hash: payloadHash,
      })
      .select("*")
      .single();

    if (dossierId) {
      await supabase
        .from("dossiers")
        .update({
          verified_sticker_url: pdfPath,
          visual_verification: checks,
          status: allPassed ? "remediated" : "audited",
        })
        .eq("id", dossierId);
    }

    return NextResponse.json({
      allPassed,
      checks,
      pdfDownloadUrl: signed?.signedUrl || null,
      auditLog,
    });
  } catch (err: unknown) {
    if (browser) await browser.close();
    const { message, status } = formatGeminiRouteError(
      err,
      "Visual verification failed",
    );
    return NextResponse.json({ error: message }, { status });
  }
}
