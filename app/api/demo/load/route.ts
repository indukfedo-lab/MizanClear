import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

const DEMO_STORAGE_FILES = [
  {
    slotId: "artwork",
    fileName: "artwork_lumiglow_en_only.pdf",
    storagePath: "demo-lumiglow/artwork_artwork_lumiglow_en_only.pdf",
  },
  {
    slotId: "coa",
    fileName: "coa_2025_14mo_ph31.pdf",
    storagePath: "demo-lumiglow/coa_coa_2025_14mo_ph31.pdf",
  },
  {
    slotId: "fsc",
    fileName: "fsc_notarized_no_apostille.pdf",
    storagePath: "demo-lumiglow/fsc_fsc_notarized_no_apostille.pdf",
  },
  {
    slotId: "halal",
    fileName: "halal_cert_unlisted_hcb.pdf",
    storagePath: "demo-lumiglow/halal_halal_cert_unlisted_hcb.pdf",
  },
  {
    slotId: "license",
    fileName: "det_license_ecommerce_only.pdf",
    storagePath: "demo-lumiglow/license_det_license_ecommerce_only.pdf",
  },
];

export async function POST() {
  try {
    const supabase = getSupabaseAdmin();

    // Verifikasi 5 PDF sintetis asli benar-benar tersedia di Supabase Storage
    const { data: listed, error: listErr } = await supabase.storage
      .from("dossiers")
      .list("demo-lumiglow");

    if (listErr) {
      return NextResponse.json(
        { error: `Supabase Storage error: ${listErr.message}` },
        { status: 502 },
      );
    }
    if (!listed || listed.length < 5) {
      return NextResponse.json(
        { error: "Synthetic demo PDFs not found..." },
        { status: 404 },
      );
    }

    const { data: dossier, error: dErr } = await supabase
      .from("dossiers")
      .insert({
        product_name: "LumiGlow Vitamin C + 8% Glycolic Acid Serum",
        is_demo: true,
        status: "staging",
      })
      .select("id")
      .single();

    if (dErr) throw dErr;

    const stagedFiles: Record<
      string,
      { name: string; size: string; meta: string; storagePath: string }
    > = {};

    for (const item of DEMO_STORAGE_FILES) {
      const obj = listed.find(
        (f) => `demo-lumiglow/${f.name}` === item.storagePath,
      );
      const byteSize = obj?.metadata?.size ?? 15000;

      await supabase.from("dossier_files").insert({
        dossier_id: dossier.id,
        slot_id: item.slotId,
        file_name: item.fileName,
        mime_type: "application/pdf",
        file_size: byteSize,
        storage_path: item.storagePath,
      });

      stagedFiles[item.slotId] = {
        name: item.fileName,
        size: `${Math.max(1, Math.round(byteSize / 1024))} KB`,
        meta: "Real synthetic PDF staged from Supabase Storage",
        storagePath: item.storagePath,
      };
    }

    return NextResponse.json({ dossierId: dossier.id, files: stagedFiles });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed loading demo";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
