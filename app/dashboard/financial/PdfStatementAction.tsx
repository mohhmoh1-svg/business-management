"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ShopStatement } from "../../../lib/business-shop-report";
import { createStatementPdf } from "./statement-pdf";

type Prepared = { file: File; url: string; canShare: boolean };

export default function PdfStatementAction({ report, mode }: { report: ShopStatement; mode: "print" | "share" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const generation = useRef(0);
  const activeUrl = useRef<string | null>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [sharing, setSharing] = useState(false);

  function clearUrl() {
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = null;
  }
  useEffect(() => () => {
    generation.current += 1;
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = null;
  }, []);
  function reset() {
    generation.current += 1;
    clearUrl(); setPrepared(null); setBusy(false); setError(""); setShareStatus(""); setSharing(false);
  }
  async function prepare() {
    reset();
    const current = generation.current;
    setBusy(true);
    try {
      const file = await createStatementPdf(report);
      if (generation.current !== current) return;
      const url = URL.createObjectURL(file);
      activeUrl.current = url;
      let canShare = false;
      try {
        canShare = typeof navigator.share === "function" &&
          typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
      } catch { /* Downloads remain available. */ }
      setPrepared({file,url,canShare});
    } catch {
      if (generation.current === current) setError("تعذر تجهيز ملف PDF. أعد المحاولة.");
    } finally {
      if (generation.current === current) setBusy(false);
    }
  }
  function open() {
    dialog.current?.showModal();
    void prepare();
  }
  async function share() {
    if (!prepared || !prepared.canShare || sharing) return;
    const current = generation.current;
    setShareStatus(""); setSharing(true);
    try {
      // Must be called during a user's click with the file already prepared.
      await navigator.share({ files: [prepared.file] });
      // The share sheet does not establish that WhatsApp actually sent the file.
      if (generation.current === current) setShareStatus("راجع المحادثة للتأكد من إتمام الإرسال.");
    } catch (e) {
      if (generation.current === current && !(e instanceof DOMException && e.name === "AbortError"))
        setShareStatus("تعذرت المشاركة المباشرة. نزّل الملف وأرفقه في واتساب.");
    } finally {
      if (generation.current === current) setSharing(false);
    }
  }

  const print = mode === "print";
  return <>
    <button type="button" onClick={open}
      className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${print
        ? "bg-slate-800 hover:bg-slate-700" : "bg-green-700 hover:bg-green-800"}`}>
      {print ? "طباعة / حفظ PDF" : "مشاركة PDF عبر واتساب"}
    </button>
    <dialog ref={dialog} onClose={reset} dir="rtl" aria-labelledby={title}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60 print:hidden">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <h2 id={title} className="text-lg font-bold">{print ? "طباعة الكشف" : "مشاركة كشف PDF"} — {report.shopName}</h2>
        <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" data-management-button-tone="neutral">إغلاق</button>
      </div>
      <div className="space-y-4 p-5">
        <div className="rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-bold">{report.shopName} / {report.shopNameEn}</p>
          <p>الشهر / Month: <span dir="ltr">{report.month}</span></p>
          <p>نفس كشف المدفوع والمتبقي بالعربية والإنجليزية، بصيغة A4 PDF.</p>
        </div>
        {busy && <p role="status" className="text-sm text-slate-600">جارٍ تجهيز الكشف...</p>}
        {error && <div role="alert" className="space-y-2 text-sm text-red-700">
          <p>{error}</p>
          <button type="button" onClick={() => void prepare()} className="rounded-lg border border-slate-300 px-3 py-2">إعادة المحاولة</button>
        </div>}
        {prepared && <>
          {print ? <p className="text-sm text-slate-600">افتح PDF ثم اضغط زر الطباعة في عارض الملف.</p> :
            <p className="text-sm text-slate-600">{prepared.canShare
              ? "اضغط مشاركة الملف واختر واتساب والمستلم. لن يُرسل تلقائيًا."
              : "يتم تنزيل نفس الكشف. افتح واتساب وأرفق ملف PDF بالمحادثة المطلوبة."}</p>}
          <div className="flex flex-wrap gap-2">
            {print ? <a href={prepared.url} target="_blank" rel="noopener noreferrer"
              className="rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-bold text-white">فتح PDF للطباعة</a> :
              prepared.canShare && <button type="button" onClick={() => void share()} disabled={sharing}
                className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                {sharing ? "جارٍ فتح المشاركة..." : "مشاركة الملف"}
              </button>}
            {!print && <a href={prepared.url} target="_blank" rel="noopener noreferrer"
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold">معاينة PDF</a>}
            <a href={prepared.url} download={prepared.file.name}
              className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-bold">تنزيل PDF</a>
            {!print && <a href="https://web.whatsapp.com/" target="_blank" rel="noopener noreferrer"
              className="rounded-lg border border-green-700 px-4 py-2.5 text-sm font-bold text-green-700">فتح واتساب ويب</a>}
          </div>
          <p dir="ltr" className="break-all text-xs text-slate-500">{prepared.file.name}</p>
          {shareStatus && <p role="status" className="text-sm text-slate-600">{shareStatus}</p>}
        </>}
      </div>
    </dialog>
  </>;
}
