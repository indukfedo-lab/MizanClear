import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");

import { createClient } from "@supabase/supabase-js";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const DEMO_DOCS = [
  {
    slot: "artwork",
    fileName: "artwork_lumiglow_en_only.pdf",
    title: "PACKAGING ARTWORK SPECIFICATION (SYNTHETIC DEMO)",
    lines: [
      "Product Name: LumiGlow Vitamin C + 8% Glycolic Acid Serum",
      "Net Volume: 30 ml (1.0 fl oz) | PAO: 12M | Batch: LG2612A | EXP: 12/2028",
      "Languages Present on Pack: English ONLY (No Arabic text)",
      "Front Panel Claim: Cures acne & eliminates eczema permanently in 7 days.",
      "Ingredients (INCI): Aqua, Glycolic Acid (8%), Ascorbic Acid, Glycerin, Parfum.",
      "Halal Logo on Pack: Yes (Halal Certified)",
      "Warnings on Pack: For external use only. (No AHA Sunburn Alert present)",
      "Country of Origin: Made in South Korea",
      "Manufacturer: K-Beauty Lab Co., Incheon Free Economic Zone, South Korea",
    ],
  },
  {
    slot: "coa",
    fileName: "coa_2025_14mo_ph31.pdf",
    title: "CERTIFICATE OF ANALYSIS & QUANTITATIVE FORMULA (SYNTHETIC DEMO)",
    lines: [
      "Document Reference: COA-KBL-2025-1002",
      "Issue Date: 2025-10-01 (14 months prior to Dec 2026)",
      "Product: LumiGlow Vitamin C + 8% Glycolic Acid Serum (Leave-on)",
      "Manufacturer: K-Beauty Lab Co., Incheon Free Economic Zone, South Korea",
      "Physical Test Results: Appearance: Clear Liquid | Measured pH: 3.1",
      "Microbiology: Total Aerobic < 10 CFU/g (PASS) | Heavy Metals: Lead < 1 ppm, Mercury: Absent",
      "Quantitative INCI Breakdown:",
      "- Aqua: 81.50%",
      "- Glycolic Acid: 8.00%",
      "- Ascorbic Acid: 5.00%",
      "- Glycerin: 4.50%",
      "- Parfum: 1.00% (contains Linalyl Acetate 0.04%, Pinene 0.02%, Vanillin 0.015%)",
    ],
  },
  {
    slot: "fsc",
    fileName: "fsc_notarized_no_apostille.pdf",
    title: "FREE SALE CERTIFICATE (SYNTHETIC DEMO)",
    lines: [
      "Issuing Authority: Korea Cosmetic Association (KCA)",
      "Country of Origin: South Korea",
      "Product: LumiGlow Vitamin C + 8% Glycolic Acid Serum",
      "Brand Owner / Exporter: LumiGlow Beauty Inc., Gangnam-gu, Seoul, South Korea",
      "Attestation Status: Local Notary Public Stamp Only. Hague Apostille: NONE.",
      "Certification: Freely sold in the Republic of Korea.",
    ],
  },
  {
    slot: "halal",
    fileName: "halal_cert_unlisted_hcb.pdf",
    title: "HALAL CERTIFICATE (SYNTHETIC DEMO)",
    lines: [
      "Certificate No: GHC-2024-9910",
      "Issuing Body: Global Halal Cert Ltd",
      "Scope: Cosmetics & Personal Care",
      "Product Covered: LumiGlow Vitamin C + 8% Glycolic Acid Serum",
      "Validity: Issued 2024-05-01 | Expiry: 2026-05-01 (EXPIRED)",
      "MoIAT Accreditation Status: Not Listed",
    ],
  },
  {
    slot: "license",
    fileName: "det_license_ecommerce_only.pdf",
    title:
      "DUBAI DEPARTMENT OF ECONOMY AND TOURISM - TRADE LICENSE (SYNTHETIC DEMO)",
    lines: [
      "License Number: 984120",
      "Company Name: Al-Noor Digital Trading LLC, Dubai, UAE",
      "Legal Type: Limited Liability Company (Mainland)",
      "Licensed Activities:",
      "- Activity Code 4791001: General E-Commerce",
      "Note: Does NOT include Cosmetics & Personal Care Trading (4772002 / 4649014).",
      "Expiry Date: 2027-11-30 (Active)",
    ],
  },
];

async function buildPdfBuffer(title, lines) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawText(title, {
    x: 45,
    y: 785,
    size: 13,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  let y = 750;
  for (const line of lines) {
    page.drawText(line, {
      x: 45,
      y,
      size: 10.5,
      font: regular,
      color: rgb(0.15, 0.2, 0.25),
    });
    y -= 22;
  }
  return Buffer.from(await pdfDoc.save());
}

async function main() {
  for (const doc of DEMO_DOCS) {
    const buffer = await buildPdfBuffer(doc.title, doc.lines);
    const storagePath = `demo-lumiglow/${doc.slot}_${doc.fileName}`;
    const { error } = await supabase.storage
      .from("dossiers")
      .upload(storagePath, buffer, {
        contentType: "application/pdf",
        upsert: true,
      });

    if (error) {
      console.error(`Failed uploading ${storagePath}:`, error);
      process.exit(1);
    }
    console.log(
      `Uploaded real synthetic PDF -> ${storagePath} (${buffer.length} bytes)`,
    );
  }
  console.log("Done seeding 5 real synthetic demo PDFs to Supabase Storage.");
}

main();
