"use client";

import React, { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Send,
  Download,
  Copy,
  Check,
  RefreshCw,
  Eye,
  Lock,
  Menu,
  X,
  ArrowRight,
  Info,
  FileJson,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  FileCheck2,
  ClipboardList,
  SlidersHorizontal,
  Trash2,
  Scale,
  Wrench,
  FileWarning,
  Printer,
} from "lucide-react";

interface UploadSlotFile {
  name: string;
  size: string;
  meta: string;
  format?: string;
  storagePath?: string;
  isSample?: boolean;
}

interface UploadSlot {
  id: "artwork" | "coa" | "fsc" | "halal" | "license";
  label: string;
  shortLabel: string;
  hint: string;
  required: boolean;
  file: UploadSlotFile | null;
}

interface AgentTraceStep {
  id: number;
  title: string;
  tool: string;
  mode: "LIVE" | "CACHED" | "INDEXED";
  latency: string;
  status: "pass" | "warning" | "critical";
  summary: string;
  citation: string;
}

interface FindingItem {
  code: string;
  severity: "Critical" | "Warning" | "Info";
  issue: string;
  source_doc: string;
  citation: string;
  recommended_fix: string;
}

interface AuditLogRow {
  id: string;
  created_at?: string;
  actor: string;
  action: string;
  payload_hash: string;
}

interface ExtractedPayload {
  productName?: string;
  productNameAr?: string;
  netVolume?: string;
  pao?: string;
  batchNumber?: string;
  expiryDate?: string;
  countryOfOrigin?: string;
  importerName?: string;
  claimsDetected?: string[];
  labelIngredients?: string[];
  coaIngredients?: { name: string; percentage: number }[];
}

const INITIAL_UPLOAD_SLOTS: UploadSlot[] = [
  {
    id: "artwork",
    label: "Packaging Artwork / Label",
    shortLabel: "Artwork",
    hint: "Front & back label layout (PDF, PNG, or JPEG)",
    required: true,
    file: null,
  },
  {
    id: "coa",
    label: "Certificate of Analysis (CoA) & Formula",
    shortLabel: "CoA & Formula",
    hint: "Quantitative INCI breakdown, pH, microbiology & heavy metals",
    required: true,
    file: null,
  },
  {
    id: "fsc",
    label: "Free Sale Certificate (FSC)",
    shortLabel: "FSC",
    hint: "Issued by country-of-origin authority with Hague Apostille",
    required: true,
    file: null,
  },
  {
    id: "halal",
    label: "Halal Certificate",
    shortLabel: "Halal Cert",
    hint: "Required only if a Halal claim or logo appears on pack",
    required: false,
    file: null,
  },
  {
    id: "license",
    label: "UAE Trade License (DET / Free Zone)",
    shortLabel: "Trade License",
    hint: "Importer trade license showing cosmetics trading activity codes",
    required: true,
    file: null,
  },
];

const DEFAULT_REJECTION_TEXT =
  'APPLICATION RETURNED FOR AMENDMENT (DM-REJ-2026-88412): (1) Manufacturer address on Free Sale Certificate ("Gangnam-gu, Seoul") does not match Certificate of Analysis ("Incheon Free Economic Zone"). (2) Ingredient "Collagen" declared without specifying non-porcine/marine source documentation. (3) Missing Arabic sunburn warning required for Alpha Hydroxy Acid (AHA) products.';

function inferFileFormat(fileName: string, mimeType?: string): string {
  const ext = fileName.split(".").pop()?.trim().toUpperCase();
  if (ext && ["PDF", "PNG", "JPG", "JPEG"].includes(ext)) {
    return ext === "JPG" ? "JPEG" : ext;
  }
  if (mimeType?.includes("pdf")) return "PDF";
  if (mimeType?.includes("png")) return "PNG";
  if (mimeType?.includes("jpeg") || mimeType?.includes("jpg")) return "JPEG";
  return "FILE";
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return "Just now";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function Main() {
  const [activeTab, setActiveTab] = useState<
    "intake" | "trace" | "remediation" | "rejection"
  >("intake");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showSystemStatus, setShowSystemStatus] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);

  // Dynamic External Connector Health Status
  const [apiHealth, setApiHealth] = useState({
    pubchem: "CHECKING",
    moiat: "CHECKING",
    cosing: "INDEXED",
    dubaiPulse: "CHECKING",
  });

  // View 1: Upload Documents State
  const [dossierId, setDossierId] = useState<string | null>(null);
  const [slots, setSlots] = useState<UploadSlot[]>(INITIAL_UPLOAD_SLOTS);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  // View 2: Review Results State
  const [isRunningAgent, setIsRunningAgent] = useState(false);
  const [traceSteps, setTraceSteps] = useState<AgentTraceStep[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [extracted, setExtracted] = useState<ExtractedPayload | null>(null);
  const [undeclaredAllergens, setUndeclaredAllergens] = useState<
    { name: string; nameAr: string; pct: number }[]
  >([]);
  const [matchedMedClaims, setMatchedMedClaims] = useState<
    { claim: string; rewrite: string; citation: string }[]
  >([]);
  const [hasAha, setHasAha] = useState(false);
  const [baseScore, setBaseScore] = useState<number>(0);
  const [auditComplete, setAuditComplete] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<"All" | "Critical" | "Warning">("All");
  const [expandedFindingCode, setExpandedFindingCode] = useState<string | null>(null);
  const [showTraceTechnicalDetails, setShowTraceTechnicalDetails] = useState(false);

  // View 3: Fix Issues (Claim Revision, Contact Supplier, Label Quality Check, Audit History)
  const [claimAccepted, setClaimAccepted] = useState(false);
  const [supplierEmail, setSupplierEmail] = useState("you@example.com");
  const [customEmailBody, setCustomEmailBody] = useState<string | null>(null);
  const [hitlAuthorized, setHitlAuthorized] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<"draft" | "sent" | "failed">("draft");
  const [emailErrorMsg, setEmailErrorMsg] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const [isVerifyingVisual, setIsVerifyingVisual] = useState(false);
  const [visualVerified, setVisualVerified] = useState(false);
  const [pdfDownloadUrl, setPdfDownloadUrl] = useState<string | null>(null);
  const [visualNotes, setVisualNotes] = useState<string>("");
  const [visualChecks, setVisualChecks] = useState<
    { id: string; label: string; status: "idle" | "running" | "pass" | "fail" }[]
  >([
    { id: "rtl", label: 'RTL Arabic Layout Integrity (dir="rtl")', status: "idle" },
    { id: "font", label: "Arabic-to-English Font Ratio (≥ 1.0)", status: "idle" },
    { id: "dm14", label: "14 DM-HSD-GU116 Mandatory Elements", status: "idle" },
    { id: "gso80", label: "GSO 1943:2024 80-Allergen Declaration", status: "idle" },
  ]);

  // View 4: Respond to Rejection State
  const [rejectionRefId, setRejectionRefId] = useState("DM-REJ-2026-88412");
  const [rejectionInput, setRejectionInput] = useState(DEFAULT_REJECTION_TEXT);
  const [isAnalyzingRej, setIsAnalyzingRej] = useState(false);
  const [rejResult, setRejResult] = useState<{
    rootCauses: { code: string; title: string; clause: string; detail: string }[];
    syncedChanges: string[];
    rebuttalLetter: string;
  } | null>(null);
  const [rebuttalText, setRebuttalText] = useState("");
  const [copiedRebuttal, setCopiedRebuttal] = useState(false);

  const showToast = (
    message: string,
    type: "success" | "error" | "info" = "info"
  ) => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Load Google Fonts + External API Health Check on mount
  useEffect(() => {
    const link = document.createElement("link");
    link.href =
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Arabic:wght@400;500;600;700&display=swap";
    link.rel = "stylesheet";
    document.head.appendChild(link);

    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => setApiHealth(data))
      .catch(() =>
        setApiHealth({
          pubchem: "CACHED",
          moiat: "CACHED",
          cosing: "INDEXED",
          dubaiPulse: "CACHED",
        })
      );
  }, []);

  // Dismiss mobile navigation drawer on Escape key
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  // 1. Real File Upload to Supabase Storage (preserves exact /api/upload contract)
  const handleFileUpload = async (slotId: UploadSlot["id"], file: File) => {
    const replacingDemo = slots.some((s) => s.file?.isSample);
    setUploadingSlot(slotId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("slotId", slotId);
      if (dossierId && !replacingDemo) formData.append("dossierId", dossierId);

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setDossierId(data.dossierId);
      setSlots((prev) =>
        prev.map((s) =>
          s.id === slotId
            ? {
                ...s,
                file: {
                  ...data.file,
                  size: formatFileSize(file.size) || data.file.size,
                  format: inferFileFormat(file.name, file.type),
                  isSample: false,
                },
              }
            : replacingDemo
              ? { ...s, file: null }
              : s
        )
      );
      if (replacingDemo) {
        setAuditComplete(false);
        setExtracted(null);
        setFindings([]);
        setTraceSteps([]);
        setMatchedMedClaims([]);
        setUndeclaredAllergens([]);
        setHasAha(false);
        setVisualVerified(false);
        setPdfDownloadUrl(null);
        setVisualNotes("");
        setVisualChecks((prev) => prev.map((c) => ({ ...c, status: "idle" })));
      }
      showToast(`Uploaded ${file.name}`, "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Upload error", "error");
    } finally {
      setUploadingSlot(null);
    }
  };

  // Client-side slot removal
  const handleClearSlot = (slotId: UploadSlot["id"]) => {
    setSlots((prev) =>
      prev.map((s) => (s.id === slotId ? { ...s, file: null } : s))
    );
  };

  // 2. Load 5 Synthetic Demo PDFs from Supabase Storage (preserves exact /api/demo/load contract)
  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      const res = await fetch("/api/demo/load", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed loading sample dossier");

      setDossierId(data.dossierId);
      setSlots((prev) =>
        prev.map((slot) => {
          const staged = data.files[slot.id];
          if (!staged) return { ...slot, file: null };
          return {
            ...slot,
            file: {
              ...staged,
              format: inferFileFormat(staged.name, "application/pdf"),
              isSample: true,
            },
          };
        })
      );
      showToast(
        "Sample dossier staged (5 synthetic PDFs). Ready to run compliance check.",
        "success"
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Sample dossier failed to load", "error");
    } finally {
      setLoadingDemo(false);
    }
  };

  // 3. Run Compliance Verification Pipeline (preserves exact /api/agent/run contract)
  const handleRunAgent = async () => {
    const activeDossierId = dossierId;
    if (!activeDossierId) {
      showToast("Upload documents or load the sample dossier first.", "error");
      return;
    }

    setActiveTab("trace");
    setIsRunningAgent(true);
    setAuditComplete(false);
    setTraceSteps([]);
    setFindings([]);
    setMatchedMedClaims([]);
    setUndeclaredAllergens([]);
    setExpandedFindingCode(null);

    const activeSlotIds = slots
      .filter((s) => s.file !== null)
      .map((s) => s.id);

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dossierId: activeDossierId, activeSlotIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Compliance check failed");

      setExtracted(data.extracted);
      setTraceSteps(data.trace || []);
      setFindings(data.findings || []);
      setBaseScore(data.complianceScore ?? 0);
      setUndeclaredAllergens(data.undeclaredAllergens || []);
      setMatchedMedClaims(data.matchedMedClaims || []);
      setHasAha(Boolean(data.hasAha));
      setAuditComplete(true);
      setClaimAccepted(false);
      setEmailStatus("draft");
      setEmailErrorMsg(null);
      setCustomEmailBody(null);
      setHitlAuthorized(false);
      setVisualVerified(false);
      setPdfDownloadUrl(null);
      setVisualNotes("");
      setVisualChecks((prev) => prev.map((c) => ({ ...c, status: "idle" })));

      if (data.auditLog) {
        setAuditLogs((prev) => [data.auditLog, ...prev]);
      }
      showToast("Compliance verification completed.", "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Verification error", "error");
    } finally {
      setIsRunningAgent(false);
    }
  };

  const emailSent = emailStatus === "sent";

  // Dynamic Readiness Score after client-side remediation actions
  const complianceScore = auditComplete
    ? Math.min(
        98,
        baseScore +
          (claimAccepted ? 18 : 0) +
          (emailSent ? 20 : 0) +
          (visualVerified ? 22 : 0)
      )
    : 0;
  const criticalFindingsCount = findings.filter((f) => f.severity === "Critical").length;
  const warningFindingsCount = findings.filter((f) => f.severity === "Warning").length;
  const remainingBlockers = Math.max(
    0,
    criticalFindingsCount -
      (claimAccepted ? 1 : 0) -
      (emailSent ? 2 : 0) -
      (visualVerified ? 2 : 0)
  );

  // Dynamic Bilingual Label Data (strictly from uploaded dossier — zero demo fallbacks)
  const productName = extracted?.productName?.trim() || "Not declared on uploaded pack";
  const productNameAr = extracted?.productNameAr?.trim() || "غير مصرح به على العبوة";
  const hasProhibitedClaim = matchedMedClaims.length > 0;
  const originalClaim =
    matchedMedClaims[0]?.claim ||
    extracted?.claimsDetected?.[0]?.trim() ||
    "No prohibited medical claim detected";
  const rawRewrite = matchedMedClaims[0]?.rewrite?.trim();
  const compliantClaimEn = hasProhibitedClaim
    ? rawRewrite
      ? rawRewrite.charAt(0).toUpperCase() + rawRewrite.slice(1)
      : "Helps improve skin appearance (compliant cosmetic claim)."
    : "No prohibited medical claim detected — no rewrite required.";
  const compliantClaimAr = hasProhibitedClaim
    ? "يساعد على تحسين المظهر العام للبشرة (ادعاء تجميلي متوافق مع بلدية دبي)."
    : "لم يتم رصد ادعاءات طبية محظورة على العبوة.";
  const stickerClaimEn = hasProhibitedClaim
    ? claimAccepted
      ? compliantClaimEn
      : originalClaim
    : extracted?.claimsDetected?.[0]?.trim() || "";
  const stickerClaimAr = hasProhibitedClaim ? compliantClaimAr : "";
  const claimCitation =
    matchedMedClaims[0]?.citation || "DM-HSD-GU116-CPCP2 V2.1 Cl. 4.2 / GSO 2528:2024";

  const extractedCoaNames = (extracted?.coaIngredients || [])
    .map((i) => i.name?.trim())
    .filter((n): n is string => Boolean(n));
  const extractedLabelNames = (extracted?.labelIngredients || [])
    .map((n) => n?.trim())
    .filter((n): n is string => Boolean(n));
  const baseIngredientNames =
    extractedCoaNames.length > 0 ? extractedCoaNames : extractedLabelNames;

  const mergedIngredientsEn = [
    ...baseIngredientNames,
    ...undeclaredAllergens
      .filter(
        (a) =>
          !baseIngredientNames.some((n) =>
            n.toLowerCase().includes(a.name.toLowerCase())
          )
      )
      .map((a) => a.name),
  ];

  const inciWithAllergensEn =
    mergedIngredientsEn.length > 0
      ? mergedIngredientsEn.join(", ")
      : "Not declared on uploaded pack (Pending CoA)";
  const inciWithAllergensAr =
    undeclaredAllergens.length > 0
      ? `${baseIngredientNames.length > 0 ? "المكونات وفق قائمة INCI، " : ""}${undeclaredAllergens.map((a) => a.nameAr).join("، ")}`
      : baseIngredientNames.length > 0
        ? "المكونات وفق قائمة INCI المعتمدة"
        : "غير مصرح به على العبوة (بانتظار شهادة التحليل CoA)";

  const stickerNetVolume = extracted?.netVolume?.trim() || "Not declared on uploaded pack";
  const stickerNetVolumeAr = extracted?.netVolume?.trim() || "غير مصرح به على العبوة";
  const stickerOrigin = extracted?.countryOfOrigin?.trim() || "Not declared on uploaded pack";
  const stickerBatch = extracted?.batchNumber?.trim() || "Not declared on uploaded pack";
  const stickerExpiry = extracted?.expiryDate?.trim() || "Not declared on uploaded pack";
  const stickerImporter = extracted?.importerName?.trim() || "Pending UAE Importer Details";
  const stickerPao = extracted?.pao?.trim() || "Not declared";

  const defaultSupplierEmailBody = useMemo(() => {
    const itemsText =
      findings.length > 0
        ? findings
            .map((f, i) => `${i + 1}. ${f.issue} — Action: ${f.recommended_fix}`)
            .join("\n")
        : "1. Complete compliance documentation for Dubai Municipality review.";

    return `Dear Regulatory Team,

To pass Dubai Municipality (DM-HSD-GU116-CPCP2 V2.1) & GSO 1943:2024 pre-clearance for "${productName}", please provide:
${itemsText}

Prepared via MizanClear Pre-Clearance Copilot.`;
  }, [findings, productName]);

  const activeEmailBody = customEmailBody ?? defaultSupplierEmailBody;
  const emailSubject = `[UAE Montaji Pre-Clearance] Technical Action Required: ${productName}`;

  // 4. Send Supplier Email via Resend + Audit History (preserves exact /api/hitl/send-email contract)
  const handleApproveAndSendEmail = async () => {
    if (!hitlAuthorized || !supplierEmail.trim()) return;
    setSendingEmail(true);
    setEmailErrorMsg(null);
    try {
      const res = await fetch("/api/hitl/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dossierId,
          toEmail: supplierEmail.trim(),
          subject: emailSubject,
          bodyText: activeEmailBody,
          approverName: "Compliance Approver",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Email dispatch failed");

      setEmailStatus("sent");
      if (data.auditLog) setAuditLogs((prev) => [data.auditLog, ...prev]);
      showToast(`Email sent to ${supplierEmail.trim()} and logged to Audit History.`, "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Email failed to send";
      setEmailStatus("failed");
      setEmailErrorMsg(msg);
      showToast(msg, "error");
    } finally {
      setSendingEmail(false);
    }
  };

  // 5. Render RTL PDF + PNG -> Gemini Vision Label Quality Check (preserves exact /api/sticker/verify contract)
  const handleRunVisualSelfCheck = async () => {
    setIsVerifyingVisual(true);
    setVisualVerified(false);
    setVisualChecks((prev) => prev.map((c) => ({ ...c, status: "running" })));

    try {
      const res = await fetch("/api/sticker/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dossierId,
          stickerData: {
            productName,
            productNameAr,
            claimEn: stickerClaimEn,
            claimAr: stickerClaimAr,
            netVolume: stickerNetVolume,
            inciEn: inciWithAllergensEn,
            inciAr: inciWithAllergensAr,
            includeAhaAlert: hasAha,
            origin: extracted?.countryOfOrigin?.trim() || "",
            batch: stickerBatch,
            expiry: stickerExpiry,
            importer: stickerImporter,
            pao: stickerPao,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Label quality check failed");

      setVisualChecks([
        {
          id: "rtl",
          label: 'RTL Arabic Layout Integrity (dir="rtl")',
          status: data.checks?.rtl ? "pass" : "fail",
        },
        {
          id: "font",
          label: "Arabic-to-English Font Ratio (≥ 1.0)",
          status: data.checks?.font ? "pass" : "fail",
        },
        {
          id: "dm14",
          label: "14 DM-HSD-GU116 Mandatory Elements",
          status: data.checks?.dm14 ? "pass" : "fail",
        },
        {
          id: "gso80",
          label: "GSO 1943:2024 80-Allergen Declaration",
          status: data.checks?.gso80 ? "pass" : "fail",
        },
      ]);
      const passed = Boolean(data.allPassed);
      setVisualVerified(passed);
      setPdfDownloadUrl(passed ? data.pdfDownloadUrl || null : null);
      setVisualNotes(data.checks?.notes || "");
      if (data.auditLog) setAuditLogs((prev) => [data.auditLog, ...prev]);

      showToast(
        passed
          ? "Label Quality Check passed (4/4). Verified PDF is ready to download."
          : "Label Quality Check flagged layout issues. Review notes below.",
        passed ? "success" : "error"
      );
    } catch (err: unknown) {
      setVisualChecks((prev) => prev.map((c) => ({ ...c, status: "idle" })));
      showToast(err instanceof Error ? err.message : "Label quality check error", "error");
    } finally {
      setIsVerifyingVisual(false);
    }
  };

  // Export Compliance Pack (JSON)
  const handleExportJson = () => {
    const payload = {
      schema_version: "MizanClear-Montaji-ECAS-v1.0",
      dossier_id: dossierId,
      generated_at: new Date().toISOString(),
      disclaimer:
        "Pre-clearance decision support pack. Not an official Dubai Municipality or MoIAT approval.",
      extracted_product: extracted,
      compliance_score: complianceScore,
      findings,
      visual_verified: visualVerified,
      verified_pdf_url: pdfDownloadUrl,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `MizanClear_${dossierId || "pack"}_Montaji_ECAS.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 6. Analyze Rejection Notice (preserves exact /api/rejection/analyze contract)
  const handleAnalyzeRejection = async () => {
    if (!rejectionInput.trim()) {
      showToast("Paste a rejection notice comment to analyze.", "error");
      return;
    }
    setIsAnalyzingRej(true);
    try {
      const res = await fetch("/api/rejection/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dossierId,
          refId: rejectionRefId,
          productName,
          rawText: rejectionInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Rejection analysis failed");

      setRejResult(data);
      setRebuttalText(data.rebuttalLetter || "");
      if (data.auditLog) setAuditLogs((prev) => [data.auditLog, ...prev]);
      showToast("Rejection reasons mapped and response letter drafted.", "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Analysis failed", "error");
    } finally {
      setIsAnalyzingRej(false);
    }
  };

  const uploadedCount = slots.filter((s) => s.file !== null).length;
  const requiredSlotsCount = slots.filter((s) => s.required).length;
  const requiredUploadedCount = slots.filter((s) => s.required && s.file !== null).length;
  const hasDemoFiles = slots.some((s) => s.file?.isSample);

  const filteredFindings =
    severityFilter === "All"
      ? findings
      : findings.filter((f) => f.severity === severityFilter);

  const navItems: {
    id: "intake" | "trace" | "remediation" | "rejection";
    step: string;
    label: string;
    icon: typeof UploadCloud;
    badge: string | null;
    badgeTone?: "neutral" | "danger" | "success";
  }[] = [
    {
      id: "intake",
      step: "1",
      label: "Upload Documents",
      icon: UploadCloud,
      badge: `${uploadedCount}/5`,
      badgeTone: uploadedCount >= 4 ? "success" : "neutral",
    },
    {
      id: "trace",
      step: "2",
      label: "Review Results",
      icon: ClipboardList,
      badge: auditComplete
        ? remainingBlockers > 0
          ? `${remainingBlockers} blockers`
          : "Clear"
        : null,
      badgeTone: remainingBlockers > 0 ? "danger" : "success",
    },
    {
      id: "remediation",
      step: "3",
      label: "Fix Issues",
      icon: Wrench,
      badge: visualVerified ? "Verified" : null,
      badgeTone: "success",
    },
    {
      id: "rejection",
      step: "4",
      label: "Respond to Rejection",
      icon: FileWarning,
      badge: rejResult ? `${rejResult.rootCauses.length}` : null,
      badgeTone: "neutral",
    },
  ];

  const activeNavMeta = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  const connectorDotColor = (status: string) =>
    status === "LIVE"
      ? "bg-emerald-500"
      : status === "INDEXED"
        ? "bg-slate-400"
        : "bg-amber-500";

  const connectorPillClass = (status: string) =>
    status === "LIVE"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : status === "INDEXED"
        ? "bg-slate-100 text-slate-700 border-slate-200"
        : "bg-amber-50 text-amber-800 border-amber-200";

  return (
    <div className="min-h-dvh w-full flex bg-[#F8FAFC] text-slate-900">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{ bottom: "max(1rem, env(safe-area-inset-bottom, 0px))" }}
          className={`fixed left-4 right-4 sm:left-auto sm:right-5 sm:max-w-md z-50 flex items-center gap-2.5 px-4 py-3 rounded-lg border text-sm shadow-sm ${
            toast.type === "error"
              ? "bg-rose-950 text-rose-50 border-rose-800"
              : "bg-slate-900 text-white border-slate-700"
          }`}
        >
          {toast.type === "error" ? (
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="min-w-0 break-words leading-snug">{toast.message}</span>
        </div>
      )}

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-950/50 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* SIDEBAR — Deep Navy Enterprise Workspace Rail */}
      <aside
        aria-label="Primary workflow navigation"
        className={`fixed lg:static inset-y-0 left-0 z-40 w-68 max-w-[85vw] shrink-0 overflow-y-auto bg-[#0F172A] text-slate-200 flex flex-col justify-between border-r border-slate-800 transition-transform duration-200 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          {/* Brand Header with Official Logo */}
          <div className="px-5 py-4 border-b border-slate-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-white/95 p-1 flex items-center justify-center shrink-0 border border-slate-200/20">
                <Image
                  src="/mizanclear-logo.png"
                  alt="MizanClear"
                  width={36}
                  height={36}
                  className="w-full h-full object-contain"
                  priority
                />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-white tracking-tight leading-none">
                  MizanClear
                </div>
                <p className="text-[11px] text-slate-400 mt-1 leading-none">
                  UAE Cosmetic Pre-Clearance
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Workflow Navigation */}
          <nav className="px-3 py-5 space-y-1" aria-label="Compliance workflow steps">
            <p className="px-2.5 text-[11px] font-medium text-slate-400 mb-2">
              Workflow
            </p>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-slate-800 text-white border border-slate-700/80"
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-emerald-400" : "text-slate-400"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {item.step}. {item.label}
                    </span>
                  </span>
                  {item.badge && (
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 tabular-nums ${
                        item.badgeTone === "success"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : item.badgeTone === "danger"
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-slate-800 text-slate-300 border border-slate-700"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Regulations Applied */}
          <div className="mx-3 mt-1 px-3.5 py-3 rounded-lg bg-slate-900/70 border border-slate-800">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-200 mb-2.5">
              <Scale className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              Regulations Applied
            </div>
            <ul className="space-y-2 text-[11px] text-slate-400">
              <li>
                <div className="font-mono text-slate-200">DM-HSD-GU116-CPCP2 V2.1</div>
                <div className="text-[10px] text-slate-500">Dubai Municipality Montaji Cosmetics</div>
              </li>
              <li>
                <div className="font-mono text-slate-200">GSO 1943:2024</div>
                <div className="text-[10px] text-slate-500">GCC Safety &amp; 80 Fragrance Allergens</div>
              </li>
              <li>
                <div className="font-mono text-slate-200">MoIAT ECAS &amp; UAE.S 2055-2</div>
                <div className="text-[10px] text-slate-500">Product Recall &amp; Halal HCB Directory</div>
              </li>
            </ul>
          </div>
        </div>

        {/* Footer Session Metadata */}
        <div className="px-4 py-3.5 border-t border-slate-800/90 text-[11px] text-slate-400 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span>Dossier ID</span>
            <span className="text-slate-200 font-mono">
              {dossierId ? dossierId.slice(0, 8) : "Not created"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Scope</span>
            <span className="text-slate-300">Non-Medicated Cosmetics</span>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT SHELL */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Enterprise Header */}
        <header
          style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))" }}
          className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 pb-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                className="lg:hidden min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {activeNavMeta.step}. {activeNavMeta.label}
                  </span>
                  {hasDemoFiles && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold tracking-wide bg-amber-50 text-amber-800 border border-amber-200">
                      DEMO DATA
                    </span>
                  )}
                  {extracted?.productName && (
                    <span className="hidden md:inline-block text-xs text-slate-500 truncate max-w-xs border-l border-slate-200 pl-2">
                      {extracted.productName}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSystemStatus((prev) => !prev)}
                aria-expanded={showSystemStatus}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition-colors"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    apiHealth.pubchem === "LIVE" || apiHealth.moiat === "LIVE"
                      ? "bg-emerald-500"
                      : "bg-amber-500"
                  }`}
                />
                <span>Technical Details</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    showSystemStatus ? "rotate-180" : ""
                  }`}
                />
              </button>

              <button
                type="button"
                onClick={handleLoadDemo}
                disabled={loadingDemo}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {loadingDemo && (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                )}
                {loadingDemo ? "Loading Sample..." : "Load Sample Dossier"}
              </button>
            </div>
          </div>

          {/* Collapsible Data Connector Status (keeps primary header clean while preserving transparency) */}
          {showSystemStatus && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-500 font-medium">
                External Regulatory Connectors
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { label: "PubChem PUG-REST", status: apiHealth.pubchem },
                  { label: "MoIAT Open Data", status: apiHealth.moiat },
                  { label: "CosIng / GSO 1943:2024", status: apiHealth.cosing },
                  { label: "Dubai Pulse DED", status: apiHealth.dubaiPulse },
                ].map((conn) => (
                  <span
                    key={conn.label}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium ${connectorPillClass(
                      conn.status
                    )}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${connectorDotColor(conn.status)}`}
                    />
                    <span>{conn.label}</span>
                    <span className="font-mono text-[10px] opacity-80">{conn.status}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </header>

        {/* Unobtrusive Compliance Disclaimer Banner */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-6 py-2 flex items-start sm:items-center gap-2 text-xs text-slate-600">
          <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <span className="min-w-0">
            Pre-clearance decision-support tool. Not an official Dubai Municipality or MoIAT
            approval. Final regulatory determination remains with UAE authorities.
          </span>
        </div>

        {/* WORKSPACE CANVAS */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {/* ================================================================ */}
          {/* WORKFLOW 1: UPLOAD DOCUMENTS                                     */}
          {/* ================================================================ */}
          {activeTab === "intake" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                    Upload Documents
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Upload packaging artwork, formula CoA, certificates, and trade license to verify
                    UAE cosmetic pre-clearance readiness.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {hasDemoFiles && (
                    <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200">
                      DEMO DATA
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    disabled={loadingDemo}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors"
                  >
                    {loadingDemo ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-500" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    {loadingDemo ? "Loading Sample Dossier..." : "Load Sample Dossier"}
                  </button>
                </div>
              </div>

              {/* Structured Document Checklist Table/List */}
              <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 sm:px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">
                    Required &amp; Supporting Documents
                  </span>
                  <span className="tabular-nums">
                    {requiredUploadedCount} of {requiredSlotsCount} required uploaded ·{" "}
                    {uploadedCount} of 5 total
                  </span>
                </div>

                <div className="divide-y divide-slate-200">
                  {slots.map((slot, index) => {
                    const isBusy = uploadingSlot === slot.id;
                    const file = slot.file;
                    const statusLabel = isBusy
                      ? "Uploading"
                      : file
                        ? file.isSample
                          ? "Sample Data"
                          : "Uploaded"
                        : "Missing";

                    return (
                      <div
                        key={slot.id}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) handleFileUpload(slot.id, dropped);
                        }}
                        className="px-4 sm:px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                      >
                        {/* Left: Document Meta */}
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-600 text-xs font-mono font-medium flex items-center justify-center shrink-0 mt-0.5">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="text-sm font-medium text-slate-900">
                                {slot.label}
                              </h2>
                              <span
                                className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                                  slot.required
                                    ? "bg-slate-100 text-slate-700 border-slate-200"
                                    : "bg-white text-slate-500 border-slate-200"
                                }`}
                              >
                                {slot.required ? "Required" : "Optional"}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">{slot.hint}</p>

                            {file && !isBusy && (
                              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                                <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 max-w-full truncate">
                                  <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                  <span className="truncate">{file.name}</span>
                                </span>
                                <span className="text-[11px] font-mono text-slate-500 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                  {file.format || inferFileFormat(file.name)}
                                </span>
                                <span className="text-[11px] text-slate-500 tabular-nums">
                                  {file.size}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right: Status & Actions */}
                        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2.5 shrink-0 pl-9 md:pl-0">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
                              isBusy
                                ? "bg-slate-100 text-slate-700 border-slate-200"
                                : file?.isSample
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : file
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-white text-slate-500 border-slate-200"
                            }`}
                          >
                            {isBusy ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : file ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : null}
                            {statusLabel}
                          </span>

                          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors">
                            <input
                              type="file"
                              accept=".pdf,image/png,image/jpeg"
                              className="hidden"
                              disabled={isBusy}
                              onChange={(e) => {
                                const selected = e.target.files?.[0];
                                if (selected) handleFileUpload(slot.id, selected);
                                e.target.value = "";
                              }}
                            />
                            <UploadCloud className="w-3.5 h-3.5 text-slate-500" />
                            <span>{file ? "Replace" : "Upload"}</span>
                          </label>

                          {file && !isBusy && (
                            <button
                              type="button"
                              onClick={() => handleClearSlot(slot.id)}
                              aria-label={`Remove ${slot.label}`}
                              className="inline-flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              title="Remove file from slot"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Primary Run Bar */}
                <div className="px-4 sm:px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    {uploadedCount === 0 ? (
                      <span>
                        Upload at least one document or click <strong>Load Sample Dossier</strong>{" "}
                        to begin.
                      </span>
                    ) : (
                      <span>
                        Checks documents against{" "}
                        <span className="font-mono text-slate-800">DM V2.1</span>,{" "}
                        <span className="font-mono text-slate-800">GSO 1943:2024</span>, and{" "}
                        <span className="font-mono text-slate-800">MoIAT ECAS</span>.
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleRunAgent}
                    disabled={uploadedCount === 0 || isRunningAgent}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium transition-colors shrink-0"
                  >
                    {isRunningAgent ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileCheck2 className="w-4 h-4" />
                    )}
                    {isRunningAgent ? "Running Verification..." : "Run Compliance Check"}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* ================================================================ */}
          {/* WORKFLOW 2: REVIEW RESULTS                                       */}
          {/* ================================================================ */}
          {activeTab === "trace" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                    Review Results
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    {auditComplete
                      ? `Compliance assessment for ${productName}.`
                      : "Run a compliance check from Upload Documents to review readiness and flagged issues."}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRunAgent}
                    disabled={isRunningAgent || !dossierId}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isRunningAgent ? "animate-spin" : ""}`}
                    />
                    {isRunningAgent ? "Verifying..." : "Re-run Check"}
                  </button>
                </div>
              </div>

              {/* Unified Summary Metrics Grid (1px hairline dividers, no card bloat) */}
              <section className="bg-white rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
                {/* Readiness Score */}
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-500">Readiness Score</div>
                  {!auditComplete ? (
                    <div className="mt-2">
                      <div className="text-xl font-semibold text-slate-400">Pending</div>
                      <p className="text-xs text-slate-500 mt-1">Awaiting verification</p>
                    </div>
                  ) : (
                    <div className="mt-2">
                      <div className="flex items-baseline gap-2">
                        <span
                          className={`text-2xl font-semibold tabular-nums ${
                            complianceScore >= 85 ? "text-emerald-700" : "text-slate-900"
                          }`}
                        >
                          {complianceScore}/100
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                            complianceScore >= 85
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {complianceScore >= 85 ? "Ready" : "At Risk"}
                        </span>
                      </div>
                      <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            complianceScore >= 85 ? "bg-emerald-600" : "bg-rose-600"
                          }`}
                          style={{ width: `${complianceScore}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Critical Blockers */}
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-500">Critical Blockers</div>
                  {!auditComplete ? (
                    <div className="mt-2">
                      <div className="text-xl font-semibold text-slate-400">—</div>
                      <p className="text-xs text-slate-500 mt-1">Awaiting verification</p>
                    </div>
                  ) : (
                    <div className="mt-2">
                      <div className="flex items-baseline gap-2">
                        <span className="text-2xl font-semibold tabular-nums text-slate-900">
                          {remainingBlockers}
                        </span>
                        <span className="text-xs text-slate-500">
                          of {criticalFindingsCount} critical · {warningFindingsCount} warnings
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1.5">
                        {remainingBlockers > 0
                          ? "Resolve blockers in Fix Issues before submission"
                          : "All critical blockers addressed"}
                      </p>
                    </div>
                  )}
                </div>

                {/* Illustrative Estimate: Review Delay */}
                <div className="p-5 sm:border-t xl:border-t-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      Est. Review Delay Avoided
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                      Illustrative Estimate
                    </span>
                  </div>
                  <div className="mt-2">
                    <div className="text-2xl font-semibold tabular-nums text-slate-900">
                      {!auditComplete
                        ? "—"
                        : criticalFindingsCount > 0
                          ? "4–8 weeks"
                          : "0 weeks"}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Basis: typical DM Montaji amendment cycle when errors are caught post-filing.
                    </p>
                  </div>
                </div>

                {/* Illustrative Estimate: Advisory Cost */}
                <div className="p-5 sm:border-t xl:border-t-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      Est. Advisory Cost Avoided
                    </span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                      Illustrative Estimate
                    </span>
                  </div>
                  <div className="mt-2">
                    <div className="text-2xl font-semibold tabular-nums text-slate-900">
                      {!auditComplete ? "—" : "AED 2,000+"}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Basis: indicative external consultant review fee per cosmetic SKU.
                    </p>
                  </div>
                </div>
              </section>

              {/* Active Loading Indicator */}
              {isRunningAgent && (
                <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col sm:flex-row items-center justify-center gap-3 text-sm text-slate-700">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-700 shrink-0" />
                  <span>
                    Extracting document data and verifying against DM V2.1, GSO 1943:2024, PubChem,
                    and MoIAT registries...
                  </span>
                </div>
              )}

              {/* ISSUES FOUND — Primary Business Section */}
              <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Issues Found {auditComplete ? `(${findings.length})` : ""}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Click any issue to expand full regulatory reference and remediation details.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg w-full sm:w-auto">
                    {(
                      [
                        { id: "All", count: findings.length },
                        { id: "Critical", count: criticalFindingsCount },
                        { id: "Warning", count: warningFindingsCount },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSeverityFilter(tab.id)}
                        className={`flex-1 sm:flex-initial px-3 py-1 rounded-md text-xs font-medium transition-colors tabular-nums ${
                          severityFilter === tab.id
                            ? "bg-white text-slate-900 border border-slate-200/80"
                            : "text-slate-600 hover:text-slate-900 border border-transparent"
                        }`}
                      >
                        {tab.id} ({tab.count})
                      </button>
                    ))}
                  </div>
                </div>

                {!auditComplete && !isRunningAgent ? (
                  <div className="p-8 text-center space-y-3">
                    <p className="text-sm text-slate-600">
                      No verification results yet. Upload your dossier or load the sample dossier to
                      identify regulatory blockers.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("intake")}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800"
                    >
                      Go to Upload Documents
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : filteredFindings.length === 0 && !isRunningAgent ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    No issues match the selected filter.
                  </div>
                ) : (
                  <div
                    tabIndex={0}
                    role="region"
                    aria-label="Issues Found"
                    className="findings-table-wrap"
                  >
                    <table className="findings-table w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                          <th className="py-2.5 px-4 w-28">Severity</th>
                          <th className="py-2.5 px-4">Issue</th>
                          <th className="py-2.5 px-4">Source Document</th>
                          <th className="py-2.5 px-4">Regulatory Citation</th>
                          <th className="py-2.5 px-4">Recommended Fix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-[13px]">
                        {filteredFindings.map((item) => {
                          const isExpanded = expandedFindingCode === item.code;
                          return (
                            <React.Fragment key={item.code}>
                              <tr
                                onClick={() =>
                                  setExpandedFindingCode(isExpanded ? null : item.code)
                                }
                                className={`cursor-pointer transition-colors ${
                                  isExpanded ? "bg-slate-50" : "hover:bg-slate-50/70"
                                }`}
                              >
                                <td data-label="Severity" className="py-3.5 px-4 align-top whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium text-xs border ${
                                      item.severity === "Critical"
                                        ? "bg-rose-50 text-rose-700 border-rose-200"
                                        : "bg-amber-50 text-amber-800 border-amber-200"
                                    }`}
                                  >
                                    {item.severity === "Critical" ? (
                                      <XCircle className="w-3 h-3" />
                                    ) : (
                                      <AlertTriangle className="w-3 h-3" />
                                    )}
                                    {item.severity}
                                  </span>
                                </td>
                                <td data-label="Issue" className="py-3.5 px-4 align-top font-medium text-slate-900 max-w-xs break-words">
                                  <div className="flex items-start gap-1.5">
                                    <ChevronRight
                                      className={`w-3.5 h-3.5 text-slate-400 shrink-0 mt-1 transition-transform ${
                                        isExpanded ? "rotate-90 text-slate-700" : ""
                                      }`}
                                    />
                                    <span>{item.issue}</span>
                                  </div>
                                </td>
                                <td data-label="Source Document" className="py-3.5 px-4 align-top font-mono text-xs text-slate-600 break-words">
                                  {item.source_doc}
                                </td>
                                <td data-label="Regulatory Citation" className="py-3.5 px-4 align-top font-mono text-xs text-slate-700 break-words">
                                  {item.citation}
                                </td>
                                <td data-label="Recommended Fix" className="py-3.5 px-4 align-top text-xs text-slate-600 max-w-xs break-words">
                                  {item.recommended_fix}
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr className="bg-slate-50/90">
                                  <td colSpan={5} className="px-4 sm:px-6 py-4 border-t border-slate-100">
                                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 text-xs">
                                      <div className="space-y-2 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                                            {item.code}
                                          </span>
                                          <span className="text-slate-500">
                                            Source:{" "}
                                            <span className="font-mono text-slate-800">
                                              {item.source_doc}
                                            </span>
                                          </span>
                                        </div>
                                        <p className="text-slate-700 leading-relaxed">
                                          <strong className="text-slate-900">
                                            Regulatory Basis:{" "}
                                          </strong>
                                          <span className="font-mono">{item.citation}</span>
                                        </p>
                                        <p className="text-slate-700 leading-relaxed">
                                          <strong className="text-slate-900">
                                            Recommended Remediation:{" "}
                                          </strong>
                                          {item.recommended_fix}
                                        </p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setActiveTab("remediation");
                                        }}
                                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 font-medium shrink-0"
                                      >
                                        Resolve in Fix Issues
                                        <ArrowRight className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {auditComplete && (
                  <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setActiveTab("remediation")}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors"
                    >
                      Continue to Fix Issues
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </section>

              {/* VERIFICATION PROCESS — Clean Audit Trail with Toggleable Technical Details */}
              <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Verification Process
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Step-by-step regulatory checks executed across your uploaded dossier.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTraceTechnicalDetails((prev) => !prev)}
                    aria-expanded={showTraceTechnicalDetails}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                    {showTraceTechnicalDetails ? "Hide Technical Details" : "Technical Details"}
                  </button>
                </div>

                {traceSteps.length === 0 && !isRunningAgent ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Verification steps will appear here once a compliance check completes.
                  </div>
                ) : (
                  <ol className="divide-y divide-slate-200">
                    {traceSteps.map((step) => (
                      <li
                        key={step.id}
                        className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <span
                            className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 border ${
                              step.status === "critical"
                                ? "bg-rose-50 text-rose-700 border-rose-200"
                                : step.status === "warning"
                                  ? "bg-amber-50 text-amber-800 border-amber-200"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {step.id}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-sm font-medium text-slate-900">
                                {step.title}
                              </h3>
                              <span
                                className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                                  step.status === "critical"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : step.status === "warning"
                                      ? "bg-amber-50 text-amber-800 border-amber-200"
                                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {step.status === "critical"
                                  ? "Action Required"
                                  : step.status === "warning"
                                    ? "Review"
                                    : "Passed"}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed break-words">
                              {step.summary}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-1.5">
                              Reference:{" "}
                              <span className="font-mono text-slate-700">{step.citation}</span>
                            </p>

                            {showTraceTechnicalDetails && (
                              <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 break-words max-w-full">
                                  {step.tool}
                                </span>
                                <span
                                  className={`font-mono px-2 py-0.5 rounded border ${connectorPillClass(
                                    step.mode
                                  )}`}
                                >
                                  {step.mode}
                                </span>
                                <span className="font-mono text-slate-500 tabular-nums">
                                  Latency: {step.latency}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          )}

          {/* ================================================================ */}
          {/* WORKFLOW 3: FIX ISSUES                                           */}
          {/* ================================================================ */}
          {activeTab === "remediation" && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                  Fix Issues
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Review suggested claim revisions, contact your supplier for missing documents, and
                  verify your bilingual Arabic–English label.
                </p>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN: Claim Revision, Contact Supplier, Audit History */}
                <div className="xl:col-span-6 space-y-6 min-w-0">
                  {/* 1. Suggested Claim Revision */}
                  <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Suggested Claim Revision
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Avoids medical reclassification under Emirates Drug Establishment (EDE).
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {claimAccepted ? (
                          <>
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <Check className="w-3.5 h-3.5" />
                              Accepted
                            </span>
                            <button
                              type="button"
                              onClick={() => setClaimAccepted(false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Reset
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setClaimAccepted(true)}
                            disabled={!hasProhibitedClaim}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-100 disabled:text-slate-400 transition-colors"
                          >
                            Accept Revision
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-4 sm:p-5 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div
                          className={`p-3.5 rounded-lg border text-xs ${
                            hasProhibitedClaim
                              ? "bg-rose-50/50 border-rose-200"
                              : "bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div
                            className={`text-[11px] font-medium ${
                              hasProhibitedClaim ? "text-rose-700" : "text-slate-500"
                            }`}
                          >
                            Original Flagged Claim
                          </div>
                          <p
                            className={`mt-1.5 leading-relaxed break-words ${
                              hasProhibitedClaim
                                ? "text-rose-950 line-through"
                                : "text-slate-700"
                            }`}
                          >
                            &ldquo;{originalClaim}&rdquo;
                          </p>
                        </div>

                        <div className="p-3.5 rounded-lg bg-emerald-50/50 border border-emerald-200 text-xs">
                          <div className="text-[11px] font-medium text-emerald-800">
                            Compliant Alternative
                          </div>
                          <p className="mt-1.5 text-emerald-950 font-medium leading-relaxed break-words">
                            &ldquo;{compliantClaimEn}&rdquo;
                          </p>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <span>
                          Reference:{" "}
                          <span className="font-mono text-slate-700">{claimCitation}</span>
                        </span>
                        {!hasProhibitedClaim && (
                          <span className="text-slate-500">No claim change required</span>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* 2. Contact Supplier */}
                  <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Contact Supplier
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Send corrective documentation requests with human-in-the-loop approval.
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-medium border shrink-0 ${
                          emailStatus === "sent"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : emailStatus === "failed"
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {emailStatus === "sent"
                          ? "Sent"
                          : emailStatus === "failed"
                            ? "Failed"
                            : "Draft"}
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 space-y-4">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="supplier-email-input"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Recipient Email
                        </label>
                        <input
                          id="supplier-email-input"
                          type="email"
                          value={supplierEmail}
                          onChange={(e) => setSupplierEmail(e.target.value)}
                          disabled={emailSent}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 disabled:bg-slate-50 disabled:text-slate-500"
                          placeholder="regulatory@supplier.com"
                        />
                      </div>

                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 truncate">
                        <span className="font-medium text-slate-500 mr-1.5">Subject:</span>
                        <span className="text-slate-800">{emailSubject}</span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="supplier-body-textarea"
                            className="block text-xs font-medium text-slate-700"
                          >
                            Message Body
                          </label>
                          {customEmailBody !== null && !emailSent && (
                            <button
                              type="button"
                              onClick={() => setCustomEmailBody(null)}
                              className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
                            >
                              Reset template
                            </button>
                          )}
                        </div>
                        <textarea
                          id="supplier-body-textarea"
                          value={activeEmailBody}
                          onChange={(e) => setCustomEmailBody(e.target.value)}
                          disabled={emailSent}
                          rows={7}
                          className="w-full p-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 disabled:bg-slate-50 disabled:text-slate-500"
                        />
                      </div>

                      {emailStatus === "failed" && emailErrorMsg && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                          <strong>Delivery failed:</strong> {emailErrorMsg}
                        </div>
                      )}

                      <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <input
                          type="checkbox"
                          checked={hitlAuthorized}
                          onChange={(e) => setHitlAuthorized(e.target.checked)}
                          disabled={emailSent}
                          className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <span className="leading-relaxed">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-900">
                            <Lock className="w-3 h-3 text-slate-500" />
                            Human-in-the-loop authorization:
                          </span>{" "}
                          I verify this request and authorize dispatching it to the supplier and
                          recording my approval in Audit History.
                        </span>
                      </label>

                      <button
                        type="button"
                        onClick={handleApproveAndSendEmail}
                        disabled={
                          !hitlAuthorized || !supplierEmail.trim() || emailSent || sendingEmail
                        }
                        className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                      >
                        {sendingEmail ? (
                          <RefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        {emailSent
                          ? "Email Sent & Logged"
                          : sendingEmail
                            ? "Sending Email..."
                            : "Authorize & Send Email"}
                      </button>
                    </div>
                  </section>

                  {/* 4. Audit History */}
                  <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">Audit History</h2>
                        <p className="text-xs text-slate-500">
                          Chronological log of verification runs, label checks, and approvals.
                        </p>
                      </div>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {auditLogs.length} events
                      </span>
                    </div>

                    <div className="p-4 sm:p-5 max-h-64 overflow-y-auto">
                      {auditLogs.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          No events recorded yet. Run a compliance check, label check, or supplier
                          email to record immutable audit entries.
                        </p>
                      ) : (
                        <ol className="relative border-l border-slate-200 ml-2 space-y-4">
                          {auditLogs.map((log) => (
                            <li key={log.id} className="pl-4 relative">
                              <span
                                className="w-2 h-2 rounded-full bg-emerald-600 absolute -left-[4.5px] top-1.5"
                                aria-hidden="true"
                              />
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="text-xs font-medium text-slate-900">
                                  {log.actor}
                                </span>
                                <span className="text-[11px] text-slate-400 tabular-nums">
                                  {formatTimestamp(log.created_at)}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5 break-words leading-relaxed">
                                {log.action}
                              </p>
                              <div className="text-[10px] font-mono text-slate-400 mt-1 break-all">
                                {log.payload_hash}
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </section>
                </div>

                {/* RIGHT COLUMN: Bilingual Label Preview + Label Quality Check */}
                <div className="xl:col-span-6 space-y-6 min-w-0">
                  <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-4 sm:px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Bilingual Compliance Label Preview
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Populated dynamically from your uploaded documents.
                        </p>
                      </div>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                        DM V2.1 · GSO 1943
                      </span>
                    </div>

                    {/* Specimen Frame */}
                    <div className="p-4 sm:p-5 bg-slate-50/80 border-b border-slate-200">
                      <div className="border border-slate-900 rounded-lg p-4 bg-[#FFFDF9] space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-slate-300 pb-3">
                          <div className="space-y-1.5 text-[11px] text-slate-800 min-w-0 break-words">
                            <div className="text-xs font-bold text-slate-950">{productName}</div>
                            {stickerClaimEn && (
                              <p className="text-[10.5px] text-slate-600 leading-relaxed">
                                {stickerClaimEn}
                              </p>
                            )}
                            <div className="font-semibold text-[10.5px]">
                              Net Vol: {stickerNetVolume}
                            </div>
                            <div className="text-[10.5px] leading-relaxed">
                              <strong>Ingredients (INCI):</strong> {inciWithAllergensEn}
                            </div>
                            {hasAha && (
                              <div className="p-2 rounded bg-amber-50 border border-amber-300 text-[10px] leading-snug">
                                <strong>SUNBURN ALERT (AHA):</strong> Contains Alpha Hydroxy Acid
                                (AHA) that may increase skin sensitivity to the sun. Use sunscreen
                                &amp; limit sun exposure for a week afterwards.
                              </div>
                            )}
                          </div>

                          <div
                            dir="rtl"
                            className="space-y-1.5 text-[11px] text-slate-800 min-w-0 break-words border-t sm:border-t-0 sm:border-r border-slate-300 pt-3 sm:pt-0 sm:pr-4"
                            style={{ fontFamily: "'Noto Sans Arabic', sans-serif" }}
                          >
                            <div className="text-xs font-bold text-slate-950">{productNameAr}</div>
                            {stickerClaimAr && (
                              <p className="text-[10.5px] text-slate-600 leading-relaxed">
                                {stickerClaimAr}
                              </p>
                            )}
                            <div className="font-semibold text-[10.5px]">
                              الحجم الصافي: {stickerNetVolumeAr}
                            </div>
                            <div className="text-[10.5px] leading-relaxed">
                              <strong>المكونات:</strong> {inciWithAllergensAr}
                            </div>
                            {hasAha && (
                              <div className="p-2 rounded bg-amber-50 border border-amber-300 text-[10px] leading-snug">
                                <strong>تحذير من حروق الشمس (AHA):</strong> يحتوي على حمض ألفا
                                هيدروكسي الذي قد يزيد حساسية البشرة للشمس. استخدم واقياً للشمس وقلل
                                التعرض للشمس لمدة أسبوع بعد الاستخدام.
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-700 break-words">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span>
                              <strong>Origin:</strong> {stickerOrigin}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong>Batch:</strong>{" "}
                              <span className="font-mono">{stickerBatch}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              <strong>EXP:</strong>{" "}
                              <span className="font-mono">{stickerExpiry}</span>
                            </span>
                          </div>
                          <span className="font-mono font-semibold px-1.5 py-0.5 rounded border border-slate-900 text-[10px] text-slate-950 shrink-0">
                            PAO {stickerPao}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 3. Label Quality Check */}
                    <div className="p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-900">
                            Label Quality Check
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Renders the print-ready RTL PDF and verifies legibility, Arabic sizing,
                            and mandatory elements.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleRunVisualSelfCheck}
                          disabled={!auditComplete || isVerifyingVisual}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors shrink-0"
                        >
                          {isVerifyingVisual ? (
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          {isVerifyingVisual ? "Checking Label..." : "Run Label Quality Check"}
                        </button>
                      </div>

                      <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 overflow-hidden">
                        {visualChecks.map((check) => (
                          <div
                            key={check.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs bg-white"
                          >
                            <span className="text-slate-700 font-medium">{check.label}</span>
                            <span
                              className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                                check.status === "pass"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : check.status === "fail"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : check.status === "running"
                                      ? "bg-slate-100 text-slate-600 border-slate-200"
                                      : "bg-slate-50 text-slate-500 border-slate-200"
                              }`}
                            >
                              {check.status === "pass"
                                ? "PASS"
                                : check.status === "fail"
                                  ? "FAIL"
                                  : check.status === "running"
                                    ? "CHECKING"
                                    : "PENDING"}
                            </span>
                          </div>
                        ))}
                      </div>

                      {visualNotes && (
                        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
                          <span className="font-medium text-slate-900">Inspector Notes: </span>
                          {visualNotes}
                        </div>
                      )}

                      {/* Verified PDF & JSON Export Actions */}
                      <div className="pt-1 space-y-2">
                        <div className="flex flex-col sm:flex-row gap-2.5">
                          {visualVerified && pdfDownloadUrl ? (
                            <a
                              href={pdfDownloadUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex-1 py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                            >
                              <Printer className="w-4 h-4" />
                              Download Verified PDF
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="flex-1 py-2.5 px-4 rounded-lg bg-slate-100 text-slate-400 border border-slate-200 text-xs font-medium flex items-center justify-center gap-2 cursor-not-allowed"
                            >
                              <Printer className="w-4 h-4" />
                              Download Verified PDF
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={handleExportJson}
                            disabled={!visualVerified}
                            className="flex-1 py-2.5 px-4 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-slate-800 text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                          >
                            <FileJson className="w-4 h-4 text-slate-600" />
                            Export Compliance Pack (JSON)
                          </button>
                        </div>

                        {!(visualVerified && pdfDownloadUrl) && (
                          <p className="text-[11px] text-slate-500">
                            {!auditComplete
                              ? "Run a compliance check first to verify and download the label."
                              : "Run Label Quality Check to generate verified PDF."}
                          </p>
                        )}
                      </div>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* WORKFLOW 4: RESPOND TO REJECTION                                 */}
          {/* ================================================================ */}
          {activeTab === "rejection" && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
                  Rejection Response Assistant
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Paste an official Dubai Municipality Montaji rejection comment to map regulatory
                  clauses and draft a formal response letter.
                </p>
              </div>

              {/* Rejection Notice Input */}
              <section className="bg-white p-4 sm:p-5 rounded-xl border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="rejection-notice-input"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Official Rejection / Amendment Comment
                    </label>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Include the full notice text from the Montaji portal for accurate clause
                      mapping.
                    </p>
                  </div>
                  <div className="w-full sm:w-52 shrink-0">
                    <label
                      htmlFor="rejection-ref-id"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Reference ID
                    </label>
                    <input
                      id="rejection-ref-id"
                      value={rejectionRefId}
                      onChange={(e) => setRejectionRefId(e.target.value)}
                      className="w-full px-3 py-1.5 rounded-lg text-xs font-mono border border-slate-300 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500"
                      placeholder="DM-REJ-2026-..."
                    />
                  </div>
                </div>

                <textarea
                  id="rejection-notice-input"
                  value={rejectionInput}
                  onChange={(e) => setRejectionInput(e.target.value)}
                  rows={4}
                  className="w-full p-3.5 rounded-lg border border-slate-300 bg-slate-50/60 text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-500 focus:bg-white"
                />

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAnalyzeRejection}
                    disabled={isAnalyzingRej || !rejectionInput.trim()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-medium transition-colors"
                  >
                    {isAnalyzingRej ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileCheck2 className="w-3.5 h-3.5" />
                    )}
                    {isAnalyzingRej
                      ? "Analyzing Notice & Drafting Response..."
                      : "Analyze Rejection Notice"}
                  </button>
                </div>
              </section>

              {rejResult && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                  {/* Left: Rejection Reasons + Recommended Dossier Updates */}
                  <div className="xl:col-span-5 space-y-6 min-w-0">
                    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Rejection Reasons ({rejResult.rootCauses.length})
                        </h2>
                      </div>
                      <div className="divide-y divide-slate-200">
                        {rejResult.rootCauses.map((rc) => (
                          <div key={rc.code} className="p-4 sm:p-5 space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-xs font-semibold text-slate-900">
                                {rc.title}
                              </h3>
                              <span className="font-mono text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded shrink-0">
                                {rc.code}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-emerald-800 break-words">
                              {rc.clause}
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed break-words">
                              {rc.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>

                    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200">
                        <h2 className="text-sm font-semibold text-slate-900">
                          Recommended Dossier Updates
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Prepared actions to complete manually before re-uploading to Dubai
                          Municipality / MoIAT.
                        </p>
                      </div>
                      <ul className="p-4 sm:p-5 space-y-3 text-xs text-slate-700">
                        {rejResult.syncedChanges.map((change, i) => (
                          <li key={i} className="flex items-start gap-2.5">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="min-w-0 break-words leading-relaxed">{change}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  </div>

                  {/* Right: Formal Business Letter Document */}
                  <section className="xl:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden min-w-0">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                          Response Letter Draft
                        </h2>
                        <p className="text-xs text-slate-500">
                          Review and edit before exporting for manual portal submission.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(rebuttalText);
                            setCopiedRebuttal(true);
                            setTimeout(() => setCopiedRebuttal(false), 2000);
                          }}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium"
                        >
                          {copiedRebuttal ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedRebuttal ? "Copied" : "Copy"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const blob = new Blob([rebuttalText], {
                              type: "text/plain;charset=utf-8",
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `MizanClear_Rebuttal_${rejectionRefId}.txt`;
                            a.click();
                            URL.revokeObjectURL(url);
                          }}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download .TXT
                        </button>
                      </div>
                    </div>

                    <div className="p-4 sm:p-6 bg-slate-50/70">
                      <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-6">
                        <div className="pb-3 mb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span>Formal Amendment Rebuttal</span>
                          <span className="font-mono text-slate-700">Ref: {rejectionRefId}</span>
                        </div>
                        <textarea
                          aria-label="Editable response letter draft"
                          value={rebuttalText}
                          onChange={(e) => setRebuttalText(e.target.value)}
                          rows={18}
                          className="w-full min-h-[320px] sm:min-h-[420px] bg-transparent text-[13px] text-slate-800 leading-7 focus:outline-none resize-y"
                        />
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
