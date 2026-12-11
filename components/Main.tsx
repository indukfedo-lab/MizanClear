"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  UploadCloud,
  FileText,
  Activity,
  Wrench,
  FileWarning,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Play,
  Sparkles,
  Send,
  Download,
  Printer,
  Copy,
  Check,
  RefreshCw,
  Clock,
  DollarSign,
  Eye,
  Lock,
  Database,
  Menu,
  X,
  ArrowRight,
  Info,
  FileJson,
  Layers,
} from "lucide-react";

interface UploadSlotFile {
  name: string;
  size: string;
  meta: string;
  storagePath?: string;
}

interface UploadSlot {
  id: "artwork" | "coa" | "fsc" | "halal" | "license";
  label: string;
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
    label: "1. Packaging Artwork / Label",
    hint: "PDF or PNG (Front & Back)",
    required: true,
    file: null,
  },
  {
    id: "coa",
    label: "2. Certificate of Analysis (CoA) & Formula",
    hint: "INCI % breakdown, pH, micro & heavy metals",
    required: true,
    file: null,
  },
  {
    id: "fsc",
    label: "3. Free Sale Certificate (FSC)",
    hint: "Country of origin authority + Hague Apostille",
    required: true,
    file: null,
  },
  {
    id: "halal",
    label: "4. Halal Certificate (Optional)",
    hint: "Required only if Halal claim/logo appears on pack",
    required: false,
    file: null,
  },
  {
    id: "license",
    label: "5. UAE Trade License (DET / Free Zone)",
    hint: "Importer activity codes for Montaji/ECAS",
    required: true,
    file: null,
  },
];

const DEFAULT_REJECTION_TEXT =
  'APPLICATION RETURNED FOR AMENDMENT (DM-REJ-2026-88412): (1) Manufacturer address on Free Sale Certificate ("Gangnam-gu, Seoul") does not match Certificate of Analysis ("Incheon Free Economic Zone"). (2) Ingredient "Collagen" declared without specifying non-porcine/marine source documentation. (3) Missing Arabic sunburn warning required for Alpha Hydroxy Acid (AHA) products.';

export default function Main() {
  const [activeTab, setActiveTab] = useState("intake");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  // Dynamic Health Check Status
  const [apiHealth, setApiHealth] = useState({
    pubchem: "CHECKING",
    moiat: "CHECKING",
    cosing: "INDEXED",
    dubaiPulse: "CHECKING",
  });

  // View 1: Real Dossier & Storage State
  const [dossierId, setDossierId] = useState<string | null>(null);
  const [slots, setSlots] = useState<UploadSlot[]>(INITIAL_UPLOAD_SLOTS);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  // View 2: Live Agent Execution State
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
  const [severityFilter, setSeverityFilter] = useState("All");

  // View 3: Remediation Studio, Visual Verifier & Real HITL Email
  const [claimAccepted, setClaimAccepted] = useState(false);
  const [supplierEmail, setSupplierEmail] = useState("you@example.com");
  const [hitlAuthorized, setHitlAuthorized] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  const [isVerifyingVisual, setIsVerifyingVisual] = useState(false);
  const [visualVerified, setVisualVerified] = useState(false);
  const [pdfDownloadUrl, setPdfDownloadUrl] = useState<string | null>(null);
  const [visualNotes, setVisualNotes] = useState<string>("");
  const [visualChecks, setVisualChecks] = useState([
    { id: "rtl", label: 'RTL Arabic Layout Integrity (dir="rtl")', status: "idle" },
    { id: "font", label: "Arabic-to-English Font Ratio (≥ 1.0)", status: "idle" },
    { id: "dm14", label: "14 DM-HSD-GU116 Mandatory Elements", status: "idle" },
    { id: "gso80", label: "GSO 1943:2024 80-Allergen Declaration", status: "idle" },
  ]);

  // View 4: Rejection Recovery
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

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Load Google Fonts + Real External API Health Check on mount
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

  // 1. Real File Upload ke Supabase Storage (Drag & Drop atau File Picker)
  const handleFileUpload = async (slotId: UploadSlot["id"], file: File) => {
    setUploadingSlot(slotId);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("slotId", slotId);
      if (dossierId) formData.append("dossierId", dossierId);

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setDossierId(data.dossierId);
      setSlots((prev) =>
        prev.map((s) => (s.id === slotId ? { ...s, file: data.file } : s))
      );
      showToast(`Uploaded ${file.name} to Supabase Storage`, "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Upload error", "error");
    } finally {
      setUploadingSlot(null);
    }
  };

  // 2. Load 5 Real Synthetic PDFs dari Supabase Storage
  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      const res = await fetch("/api/demo/load", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed loading demo PDFs");

      setDossierId(data.dossierId);
      setSlots((prev) =>
        prev.map((slot) => ({
          ...slot,
          file: data.files[slot.id] || null,
        }))
      );
      showToast(
        "Staged 5 real synthetic PDFs from Supabase Storage. Ready for live AI audit!",
        "success"
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Demo load failed", "error");
    } finally {
      setLoadingDemo(false);
    }
  };

  // 3. Jalankan Multimodal Parser + Deterministic Rule Engine + Live APIs
  const handleRunAgent = async () => {
    const activeDossierId = dossierId;
    if (!activeDossierId) {
      showToast("Please upload documents or click Load Demo Case first.", "error");
      return;
    }

    setActiveTab("trace");
    setIsRunningAgent(true);
    setAuditComplete(false);
    setTraceSteps([]);
    setFindings([]);
    setMatchedMedClaims([]);
    setUndeclaredAllergens([]);

    try {
      const res = await fetch("/api/agent/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dossierId: activeDossierId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Agent execution failed");

      setExtracted(data.extracted);
      setTraceSteps(data.trace || []);
      setFindings(data.findings || []);
      setBaseScore(data.complianceScore ?? 0);
      setUndeclaredAllergens(data.undeclaredAllergens || []);
      setMatchedMedClaims(data.matchedMedClaims || []);
      setHasAha(Boolean(data.hasAha));
      setAuditComplete(true);
      setClaimAccepted(false);
      setEmailSent(false);
      setVisualVerified(false);
      setPdfDownloadUrl(null);

      if (data.auditLog) {
        setAuditLogs((prev) => [data.auditLog, ...prev]);
      }
      showToast("Live multi-tool audit completed and persisted to Supabase", "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Agent error", "error");
    } finally {
      setIsRunningAgent(false);
    }
  };

  // Skor Dinamis Pasca Remediasi
  const complianceScore = auditComplete
    ? Math.min(
        98,
        baseScore + (claimAccepted ? 18 : 0) + (emailSent ? 20 : 0) + (visualVerified ? 22 : 0)
      )
    : 0;
  const criticalFindingsCount = findings.filter((f) => f.severity === "Critical").length;
  const remainingBlockers = Math.max(
    0,
    criticalFindingsCount - (claimAccepted ? 1 : 0) - (emailSent ? 2 : 0) - (visualVerified ? 2 : 0)
  );

  // Data Stiker Dinamis (strictly from uploaded dossier — never fall back to LumiGlow demo values)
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

  const supplierEmailBody = `Dear Regulatory Team,

To pass Dubai Municipality (DM-HSD-GU116-CPCP2 V2.1) & GSO 1943:2024 pre-clearance for "${productName}", please provide:
${findings
  .map((f, i) => `${i + 1}. ${f.issue} — Action: ${f.recommended_fix}`)
  .join("\n")}

Prepared via MizanClear Pre-Clearance Copilot.`;

  // 4. Kirim Surel Pemasok Nyata via Resend + Catat ke Supabase audit_logs
  const handleApproveAndSendEmail = async () => {
    if (!hitlAuthorized || !supplierEmail) return;
    setSendingEmail(true);
    try {
      const res = await fetch("/api/hitl/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dossierId,
          toEmail: supplierEmail,
          subject: `[UAE Montaji Pre-Clearance] Technical Action Required: ${productName}`,
          bodyText: supplierEmailBody,
          approverName: "Compliance Approver",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Email dispatch failed");

      setEmailSent(true);
      if (data.auditLog) setAuditLogs((prev) => [data.auditLog, ...prev]);
      showToast(`Real email dispatched to ${supplierEmail} & logged to Supabase`, "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Email failed", "error");
    } finally {
      setSendingEmail(false);
    }
  };

  // 5. Render PDF RTL Asli + PNG -> Cek via Gemini Vision (Closed-Loop Verifier)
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
            claimEn: claimAccepted ? compliantClaimEn : originalClaim,
            claimAr: compliantClaimAr,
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
      if (!res.ok) throw new Error(data.error || "Visual verifier failed");

      setVisualChecks([
        { id: "rtl", label: 'RTL Arabic Layout Integrity (dir="rtl")', status: data.checks?.rtl ? "pass" : "fail" },
        { id: "font", label: "Arabic-to-English Font Ratio (≥ 1.0)", status: data.checks?.font ? "pass" : "fail" },
        { id: "dm14", label: "14 DM-HSD-GU116 Mandatory Elements", status: data.checks?.dm14 ? "pass" : "fail" },
        { id: "gso80", label: "GSO 1943:2024 80-Allergen Declaration", status: data.checks?.gso80 ? "pass" : "fail" },
      ]);
      setVisualVerified(Boolean(data.allPassed));
      setPdfDownloadUrl(data.pdfDownloadUrl || null);
      setVisualNotes(data.checks?.notes || "");
      if (data.auditLog) setAuditLogs((prev) => [data.auditLog, ...prev]);

      showToast(
        data.allPassed
          ? "Real PDF rendered & Gemini Vision Self-Check PASSED (4/4)!"
          : "Visual Verifier flagged layout issues — review notes",
        data.allPassed ? "success" : "error"
      );
    } catch (err: unknown) {
      setVisualChecks((prev) => prev.map((c) => ({ ...c, status: "idle" })));
      showToast(err instanceof Error ? err.message : "Visual check error", "error");
    } finally {
      setIsVerifyingVisual(false);
    }
  };

  // Export Real Montaji/ECAS JSON Pack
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

  // 6. Real Rejection-Notice Recovery Analysis
  const handleAnalyzeRejection = async () => {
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
      showToast("Live clause-by-clause rebuttal generated", "success");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Analysis failed", "error");
    } finally {
      setIsAnalyzingRej(false);
    }
  };

  const uploadedCount = slots.filter((s) => s.file !== null).length;
  const filteredFindings =
    severityFilter === "All"
      ? findings
      : findings.filter((f) => f.severity === severityFilter);

  // Label sidebar diperbaiki agar tidak terpotong elipsis
  const navItems = [
    { id: "intake", label: "1. Dossier Intake", icon: UploadCloud, badge: `${uploadedCount}/5` },
    {
      id: "trace",
      label: "2. Agent Trace & Audit",
      icon: Activity,
      badge: auditComplete ? `${remainingBlockers} Risk` : null,
    },
    {
      id: "remediation",
      label: "3. Remediation Studio",
      icon: Wrench,
      badge: visualVerified ? "PASS" : null,
    },
    { id: "rejection", label: "4. Rejection Recovery", icon: FileWarning, badge: "DM" },
  ];

  const badgeDotColor = (status: string) =>
    status === "LIVE"
      ? "bg-emerald-500 animate-pulse"
      : status === "INDEXED"
        ? "bg-blue-500"
        : "bg-amber-500";

  return (
    <div
      className="min-h-screen flex bg-[#F8FAFC] text-slate-900"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-sm ${
            toast.type === "error"
              ? "bg-rose-950 text-rose-100 border-rose-700"
              : "bg-slate-900 text-white border-slate-700"
          }`}
        >
          {toast.type === "error" ? (
            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-72 bg-[#0F172A] text-slate-200 flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="px-6 py-5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h1 className="text-base font-bold text-white tracking-tight leading-none">
                  MizanClear
                </h1>
                <p className="text-[11px] text-slate-400 mt-1">
                  Autonomous GCC Pre-Clearance
                </p>
              </div>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-slate-400 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-3 py-5 space-y-1.5">
            <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Agentic Workflow
            </p>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all ${
                    isActive
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-sm"
                      : "text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-emerald-400" : "text-slate-400"
                      }`}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        item.badge === "PASS"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : item.badge.includes("Risk")
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mx-4 mt-2 p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 mb-2">
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              Active Regulatory Rule Pack
            </div>
            <ul className="space-y-1.5 text-[11px] text-slate-400">
              <li className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                DM-HSD-GU116-CPCP2 V2.1
              </li>
              <li className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                GSO 1943:2024 (80 Allergens)
              </li>
              <li className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                MoIAT ECAS & Halal HCB
              </li>
            </ul>
          </div>
        </div>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1.5">
          <div className="flex items-center justify-between">
            <span>Session ID</span>
            <span className="text-slate-300 font-mono">
              {dossierId ? dossierId.slice(0, 8) : "Not staged"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Target</span>
            <span className="text-emerald-400 font-medium">DCDE Youth Venture</span>
          </div>
        </div>
      </aside>

      {/* MAIN AREA */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#E2E8F0] px-4 sm:px-6 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    Dubai Cosmetics Pre-Clearance — MVP v1.0
                  </span>
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Non-Medicated Scope
                  </span>
                </div>
                {/* Dynamic Live / Cached API Health Status */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${badgeDotColor(apiHealth.pubchem)}`} />
                    PubChem PUG-REST: <strong className="text-slate-700">{apiHealth.pubchem}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${badgeDotColor(apiHealth.moiat)}`} />
                    MoIAT Open Data: <strong className="text-slate-700">{apiHealth.moiat}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${badgeDotColor(apiHealth.cosing)}`} />
                    CosIng / GSO 1943:2024: <strong className="text-slate-700">{apiHealth.cosing}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${badgeDotColor(apiHealth.dubaiPulse)}`} />
                    Dubai Pulse DED: <strong className="text-slate-700">{apiHealth.dubaiPulse}</strong>
                  </span>
                </div>
              </div>
            </div>

            <button
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-60 transition-colors shadow-sm"
            >
              {loadingDemo ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              )}
              {loadingDemo ? "Fetching 5 Demo PDFs..." : "Load Demo Case"}
            </button>
          </div>
        </header>

        <div className="bg-amber-50/90 border-b border-amber-200/80 px-4 sm:px-6 py-2 flex items-center gap-2 text-xs text-amber-900">
          <Info className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Pre-clearance decision support tool</strong> — not an official Dubai Municipality
            or MoIAT approval. Final regulatory determination remains with UAE authorities.
          </span>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* VIEW 1: REAL FILE UPLOAD DOSSIER INTAKE */}
          {activeTab === "intake" && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    1. Cross-Document Dossier Intake
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Drag &amp; drop real PDF/PNG files to Supabase Storage, or load the 5 synthetic demo
                    PDFs to run the live AI pipeline.
                  </p>
                </div>
                <button
                  onClick={handleLoadDemo}
                  disabled={loadingDemo}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-sm font-semibold transition-all shrink-0"
                >
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  Stage 5 Synthetic Demo PDFs (LumiGlow)
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {slots.map((slot) => {
                  const isUploaded = Boolean(slot.file);
                  const isBusy = uploadingSlot === slot.id;
                  return (
                    <label
                      key={slot.id}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const f = e.dataTransfer.files?.[0];
                        if (f) handleFileUpload(slot.id, f);
                      }}
                      className={`cursor-pointer rounded-2xl p-5 border-2 transition-all flex flex-col justify-between min-h-[180px] ${
                        isUploaded
                          ? "bg-white border-emerald-400 shadow-sm"
                          : "bg-white/70 border-dashed border-slate-300 hover:border-emerald-400 hover:bg-white"
                      }`}
                    >
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleFileUpload(slot.id, f);
                        }}
                      />
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-900">{slot.label}</h3>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              slot.required
                                ? "bg-slate-100 text-slate-600"
                                : "bg-blue-50 text-blue-600"
                            }`}
                          >
                            {slot.required ? "Required" : "Optional"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">{slot.hint}</p>
                      </div>

                      {isBusy ? (
                        <div className="mt-4 flex items-center justify-center gap-2 py-4 text-emerald-600 text-xs font-semibold">
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          Uploading to Supabase Storage...
                        </div>
                      ) : slot.file ? (
                        <div className="mt-4 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {slot.file.name}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-1">{slot.file.meta}</p>
                          <div className="flex items-center justify-between mt-2 text-[10px] text-emerald-700 font-medium">
                            <span>{slot.file.size} • Stored</span>
                            <span>Drop or click to replace</span>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 flex flex-col items-center justify-center py-3 text-slate-400">
                          <UploadCloud className="w-6 h-6 mb-1" />
                          <span className="text-xs font-medium">
                            Drop PDF/PNG or click to upload
                          </span>
                        </div>
                      )}
                    </label>
                  );
                })}

                <div className="rounded-2xl p-5 bg-slate-900 text-white flex flex-col justify-between min-h-[180px] shadow-md">
                  <div>
                    <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider">
                      <Play className="w-3.5 h-3.5" />
                      Real Backend Pipeline
                    </div>
                    <h3 className="text-lg font-bold mt-1.5">
                      {uploadedCount} of 5 Documents Staged
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      Executes real Gemini multimodal OCR, PubChem PUG-REST, MoIAT Open Data, and
                      Supabase GSO 1943:2024 rules.
                    </p>
                  </div>
                  <button
                    onClick={handleRunAgent}
                    disabled={uploadedCount === 0 || isRunningAgent}
                    className="mt-4 w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-emerald-500/20"
                  >
                    {isRunningAgent ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                    {isRunningAgent ? "Running Live Agent..." : "Run Autonomous Pre-Clearance Agent"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VIEW 2: LIVE AGENT TRACE & AUDIT */}
          {activeTab === "trace" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Compliance Score</span>
                    <ShieldCheck
                      className={`w-4 h-4 ${
                        complianceScore >= 85 ? "text-emerald-500" : "text-rose-500"
                      }`}
                    />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span
                      className={`text-3xl font-bold ${
                        complianceScore >= 85 ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {complianceScore}/100
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                      {!auditComplete ? "Pending" : complianceScore >= 85 ? "Ready" : "At Risk"}
                    </span>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Critical Blockers</span>
                    <XCircle className="w-4 h-4 text-rose-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900">{remainingBlockers}</span>
                    <span className="text-xs text-slate-500">
                      of {criticalFindingsCount} detected
                    </span>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Est. Delay Avoided</span>
                    <Clock className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900">
                      {criticalFindingsCount > 0 ? "4–8 Wks" : "0 Wks"}
                    </span>
                    <span className="text-xs text-slate-500">Montaji hold</span>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Est. Consultant Saved</span>
                    <DollarSign className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-slate-900">AED 2,000+</span>
                    <span className="text-xs text-slate-500">per SKU audit</span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Activity className="w-5 h-5 text-emerald-600" />
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Live Autonomous Execution Trace
                      </h3>
                      <p className="text-xs text-slate-500">
                        Real multimodal extraction, deterministic Supabase rules &amp; external API calls
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleRunAgent}
                    disabled={isRunningAgent || !dossierId}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRunningAgent ? "animate-spin" : ""}`} />
                    {isRunningAgent ? "Executing Live Pipeline..." : "Re-Run Live Audit"}
                  </button>
                </div>

                <div className="p-6 space-y-3">
                  {isRunningAgent && (
                    <div className="p-6 text-center text-sm text-emerald-700 font-medium flex items-center justify-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Downloading PDFs from Supabase Storage, parsing via Gemini Vision &amp; querying PubChem / MoIAT...
                    </div>
                  )}

                  {!isRunningAgent && traceSteps.length === 0 && (
                    <div className="text-center py-8 text-slate-500 text-sm">
                      Stage files in <strong>1. Dossier Intake</strong> and click Run Autonomous Pre-Clearance Agent.
                    </div>
                  )}

                  {traceSteps.map((step) => (
                    <div
                      key={step.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            step.status === "critical"
                              ? "bg-rose-100 text-rose-700"
                              : step.status === "warning"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {step.id}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-900">{step.title}</h4>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200/80 text-slate-700">
                              {step.tool}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                step.mode === "LIVE"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : step.mode === "INDEXED"
                                    ? "bg-blue-100 text-blue-700"
                                    : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {step.mode}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                            {step.summary}
                          </p>
                          <p className="text-[11px] font-medium text-slate-500 mt-1">
                            Citation: <span className="text-slate-700">{step.citation}</span>
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 shrink-0">
                        {step.latency}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Cross-Document Regulatory Findings ({findings.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Persisted to Supabase table <code>findings</code>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
                    {["All", "Critical", "Warning"].map((sev) => (
                      <button
                        key={sev}
                        onClick={() => setSeverityFilter(sev)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold ${
                          severityFilter === sev
                            ? "bg-white text-slate-900 shadow-sm"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {sev}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 px-4">Severity</th>
                        <th className="py-3 px-4">Issue Detected</th>
                        <th className="py-3 px-4">Source Document</th>
                        <th className="py-3 px-4">Regulatory Citation</th>
                        <th className="py-3 px-4">Recommended Fix</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredFindings.map((item) => (
                        <tr key={item.code} className="hover:bg-slate-50/80">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold text-[11px] ${
                                item.severity === "Critical"
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : "bg-amber-50 text-amber-700 border border-amber-200"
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
                          <td className="py-3.5 px-4 font-semibold text-slate-900 max-w-xs">
                            {item.issue}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600">
                            {item.source_doc}
                          </td>
                          <td className="py-3.5 px-4 text-slate-700 font-medium">
                            {item.citation}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 max-w-xs">
                            {item.recommended_fix}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-[#E2E8F0] flex justify-end">
                  <button
                    onClick={() => setActiveTab("remediation")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm"
                  >
                    Proceed to 3. Remediation Studio
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* VIEW 3: REMEDIATION STUDIO, REAL PDF VISUAL VERIFIER & HITL EMAIL */}
          {activeTab === "remediation" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 space-y-6">
                <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Compliant Cosmetic Claim Rewriter
                      </h3>
                      <p className="text-xs text-slate-500">
                        Eliminates EDE drug reclassification risk (GSO 2528:2024)
                      </p>
                    </div>
                    <button
                      onClick={() => setClaimAccepted(!claimAccepted)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                        claimAccepted
                          ? "bg-emerald-600 text-white"
                          : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                      }`}
                    >
                      {claimAccepted ? "✓ Accepted" : "Accept Rewrite"}
                    </button>
                  </div>

                  <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 text-xs">
                    <span className="font-bold text-rose-700 uppercase text-[10px]">
                      Detected Claim on Uploaded Pack
                    </span>
                    <p className={`mt-1 text-rose-900 ${hasProhibitedClaim ? "line-through" : ""}`}>
                      &ldquo;{originalClaim}&rdquo;
                    </p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
                    <span className="font-bold text-emerald-700 uppercase text-[10px]">
                      MizanClear Compliant Rewrite (DM V2.1 / GSO 2528)
                    </span>
                    <p className="mt-1 text-emerald-950 font-medium">&ldquo;{compliantClaimEn}&rdquo;</p>
                  </div>
                </div>

                {/* REAL HITL EMAIL GATE */}
                <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Lock className="w-4 h-4 text-amber-600" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Human-in-the-Loop (HITL) Supplier Action Gate
                        </h3>
                        <p className="text-xs text-slate-500">
                          Dispatches real email via Resend &amp; hashes approval to Supabase
                        </p>
                      </div>
                    </div>
                    {emailSent && (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                        Sent Live
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Recipient Email (use your test inbox for live demo)
                    </label>
                    <input
                      type="email"
                      value={supplierEmail}
                      onChange={(e) => setSupplierEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>

                  <pre className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-[11px] font-mono text-slate-700 whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {supplierEmailBody}
                  </pre>

                  <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hitlAuthorized}
                      onChange={(e) => setHitlAuthorized(e.target.checked)}
                      disabled={emailSent}
                      className="mt-0.5 rounded border-slate-300 text-emerald-600"
                    />
                    <span>
                      <strong>I verify &amp; authorize this external action</strong> to send this
                      technical email via Resend and append my approval to Supabase{" "}
                      <code>audit_logs</code>.
                    </span>
                  </label>

                  <button
                    onClick={handleApproveAndSendEmail}
                    disabled={!hitlAuthorized || emailSent || sendingEmail}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    {sendingEmail ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    {emailSent
                      ? "Supplier Email Dispatched & Logged"
                      : sendingEmail
                        ? "Sending via Resend..."
                        : "Approve & Send Real Email"}
                  </button>
                </div>

                {/* REAL SUPABASE AUDIT LOGS */}
                <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm">
                  <div className="flex items-center gap-2 mb-3">
                    <Database className="w-4 h-4 text-emerald-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Supabase Immutable Audit Log
                    </h3>
                  </div>
                  <div className="space-y-2 max-h-44 overflow-y-auto">
                    {auditLogs.length === 0 && (
                      <p className="text-xs text-slate-400">
                        Run an audit, visual check, or HITL dispatch to record immutable entries.
                      </p>
                    )}
                    {auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-[11px]"
                      >
                        <span className="font-bold text-slate-800">{log.actor}:</span>{" "}
                        <span className="text-slate-600">{log.action}</span>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {log.payload_hash}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: DYNAMIC STICKER + REAL CLOSED-LOOP VISUAL VERIFIER */}
              <div className="lg:col-span-6 space-y-6">
                <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Live Bilingual Arabic–English Sticker Preview
                      </h3>
                      <p className="text-xs text-slate-500">
                        Dynamically populated from your audited dossier
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                      DM V2.1 + GSO 1943
                    </span>
                  </div>

                  <div className="border-2 border-slate-900 rounded-xl p-4 bg-[#FFFDF9] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-slate-300 pb-3">
                      <div className="space-y-1.5 text-[11px] text-slate-800">
                        <div className="text-xs font-bold text-slate-950">{productName}</div>
                        <p className="text-[10px] text-slate-600">
                          {claimAccepted ? compliantClaimEn : originalClaim}
                        </p>
                        <div className="font-semibold text-[10px]">
                          Net Vol: {stickerNetVolume}
                        </div>
                        <div className="text-[10px] leading-relaxed">
                          <strong>Ingredients (INCI):</strong> {inciWithAllergensEn}
                        </div>
                        {hasAha && (
                          <div className="p-2 rounded bg-amber-50 border border-amber-300 text-[9.5px]">
                            <strong>SUNBURN ALERT (AHA):</strong> Contains Alpha Hydroxy Acid (AHA)
                            that may increase skin sensitivity to the sun. Use sunscreen &amp; limit
                            sun exposure for a week afterwards.
                          </div>
                        )}
                      </div>

                      <div
                        dir="rtl"
                        className="space-y-1.5 text-[11px] text-slate-800 border-t sm:border-t-0 sm:border-r border-slate-300 pt-3 sm:pt-0 sm:pr-4"
                        style={{ fontFamily: "'Noto Sans Arabic', sans-serif" }}
                      >
                        <div className="text-xs font-bold text-slate-950">{productNameAr}</div>
                        <p className="text-[10px] text-slate-600">{compliantClaimAr}</p>
                        <div className="font-semibold text-[10px]">
                          الحجم الصافي: {stickerNetVolumeAr}
                        </div>
                        <div className="text-[10px] leading-relaxed">
                          <strong>المكونات:</strong> {inciWithAllergensAr}
                        </div>
                        {hasAha && (
                          <div className="p-2 rounded bg-amber-50 border border-amber-300 text-[9.5px]">
                            <strong>تحذير من حروق الشمس (AHA):</strong> يحتوي على حمض ألفا هيدروكسي
                            الذي قد يزيد حساسية البشرة للشمس. استخدم واقياً للشمس وقلل التعرض للشمس
                            لمدة أسبوع بعد الاستخدام.
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-700">
                      <div>
                        <strong>Origin:</strong> {stickerOrigin} •{" "}
                        <strong>Batch:</strong> {stickerBatch} •{" "}
                        <strong>PAO:</strong> {stickerPao}
                      </div>
                    </div>
                  </div>
                </div>

                {/* CLOSED-LOOP VISUAL VERIFIER */}
                <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Eye className="w-4 h-4 text-emerald-600" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Closed-Loop Visual Verifier (Real PDF → PNG → Gemini Vision)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Generates real RTL PDF on server &amp; inspects rendered PNG
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={handleRunVisualSelfCheck}
                      disabled={isVerifyingVisual}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isVerifyingVisual ? "animate-spin" : ""}`} />
                      {isVerifyingVisual ? "Rendering & Inspecting..." : "Run Visual Self-Check"}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {visualChecks.map((check) => (
                      <div
                        key={check.id}
                        className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                          check.status === "pass"
                            ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                            : check.status === "fail"
                              ? "bg-rose-50 border-rose-200 text-rose-900"
                              : "bg-slate-50 border-slate-200 text-slate-600"
                        }`}
                      >
                        <span className="font-medium pr-2">{check.label}</span>
                        <span className="font-bold text-[11px] uppercase shrink-0">
                          {check.status === "idle" ? "Pending" : check.status}
                        </span>
                      </div>
                    ))}
                  </div>

                  {visualNotes && (
                    <p className="text-[11px] text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <strong>Vision Verifier Notes:</strong> {visualNotes}
                    </p>
                  )}

                  <div className="pt-2 flex flex-col sm:flex-row gap-3">
                    <a
                      href={pdfDownloadUrl || "#"}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => {
                        if (!pdfDownloadUrl) e.preventDefault();
                      }}
                      className={`flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 ${
                        pdfDownloadUrl
                          ? "bg-slate-900 hover:bg-slate-800 text-white"
                          : "bg-slate-200 text-slate-400 pointer-events-none"
                      }`}
                    >
                      <Printer className="w-4 h-4" />
                      Download Verified RTL PDF
                    </a>
                    <button
                      onClick={handleExportJson}
                      disabled={!visualVerified}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <FileJson className="w-4 h-4 text-emerald-600" />
                      Export Montaji/ECAS Pack (JSON)
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* VIEW 4: REAL REJECTION RECOVERY */}
          {activeTab === "rejection" && (
            <div className="space-y-6">
              <div className="bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      4. Rejection-Notice Recovery Engine
                    </h2>
                    <p className="text-xs text-slate-500">
                      Paste any Dubai Municipality Montaji rejection comment for live root-cause
                      clause mapping and formal CPSS rebuttal drafting.
                    </p>
                  </div>
                  <input
                    value={rejectionRefId}
                    onChange={(e) => setRejectionRefId(e.target.value)}
                    className="px-3 py-1 rounded-lg text-xs font-mono border border-slate-300"
                    placeholder="Reference ID"
                  />
                </div>

                <textarea
                  value={rejectionInput}
                  onChange={(e) => setRejectionInput(e.target.value)}
                  rows={4}
                  className="w-full p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800"
                />

                <button
                  onClick={handleAnalyzeRejection}
                  disabled={isAnalyzingRej}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold shadow-sm"
                >
                  {isAnalyzingRej ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-amber-400" />
                  )}
                  {isAnalyzingRej
                    ? "Analyzing via AI & DM Clauses..."
                    : "Analyze & Generate Live Rebuttal Pack"}
                </button>
              </div>

              {rejResult && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-5 space-y-4">
                    <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-3">
                      <h3 className="text-sm font-bold text-slate-900">Root Cause Mapping</h3>
                      {rejResult.rootCauses.map((rc) => (
                        <div
                          key={rc.code}
                          className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900">{rc.title}</span>
                            <span className="text-[10px] font-mono bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded">
                              {rc.code}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-emerald-700">
                            {rc.clause}
                          </div>
                          <p className="text-xs text-slate-600">{rc.detail}</p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white p-5 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-2.5">
                      <h3 className="text-sm font-bold text-slate-900">Synced Dossier Changes</h3>
                      <ul className="space-y-2 text-xs text-slate-700">
                        {rejResult.syncedChanges.map((change, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{change}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-[#E2E8F0] shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Editable Clause-by-Clause Rebuttal Letter
                      </h3>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(rebuttalText);
                            setCopiedRebuttal(true);
                            setTimeout(() => setCopiedRebuttal(false), 2000);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                        >
                          {copiedRebuttal ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedRebuttal ? "Copied" : "Copy"}
                        </button>
                        <button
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download .TXT
                        </button>
                      </div>
                    </div>

                    <textarea
                      value={rebuttalText}
                      onChange={(e) => setRebuttalText(e.target.value)}
                      rows={16}
                      className="w-full p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}