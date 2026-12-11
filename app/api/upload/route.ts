import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const slotId = String(formData.get("slotId") || "");
    let dossierId = formData.get("dossierId")
      ? String(formData.get("dossierId"))
      : null;

    if (!file || !slotId) {
      return NextResponse.json(
        { error: "Missing file or slotId" },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdmin();

    // Buat dossier baru jika belum ada
    if (!dossierId) {
      const { data: newDossier, error: dErr } = await supabase
        .from("dossiers")
        .insert({ product_name: "Uploaded Cosmetic Dossier", is_demo: false })
        .select("id")
        .single();
      if (dErr) throw dErr;
      dossierId = newDossier.id;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `uploads/${dossierId}/${slotId}_${safeName}`;

    const { error: upErr } = await supabase.storage
      .from("dossiers")
      .upload(storagePath, buffer, {
        contentType: file.type || "application/pdf",
        upsert: true,
      });

    if (upErr) throw upErr;

    const { error: metaErr } = await supabase.from("dossier_files").upsert(
      {
        dossier_id: dossierId,
        slot_id: slotId,
        file_name: file.name,
        mime_type: file.type || "application/pdf",
        file_size: file.size,
        storage_path: storagePath,
      },
      { onConflict: "dossier_id,slot_id" },
    );

    if (metaErr) throw metaErr;

    return NextResponse.json({
      dossierId,
      slotId,
      file: {
        name: file.name,
        size: `${(file.size / 1024).toFixed(0)} KB`,
        storagePath,
        meta: `Stored in Supabase (${file.type || "PDF"})`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
