"use client";

import { useId, useRef, useState } from "react";
import PdfStatementAction from "./PdfStatementAction";
import type { ShopStatement, StatementLanguage, StatementMessages } from "../../../lib/business-shop-report";

export function WhatsAppStatement({ shopName, messages }: { shopName: string; messages: StatementMessages }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [language, setLanguage] = useState<StatementLanguage>("both");
  const message = messages[language];
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  // Open only from the explicit second click; do not prefetch a private report.
  const whatsappUrl = "https://wa.me/?text=" + encodeURIComponent(message);
  // Very large reports should be copied and pasted manually instead of truncating data.
  const linkUsable = whatsappUrl.length <= 7500;
  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true); setCopyFailed(false);
    } catch {
      setCopied(false); setCopyFailed(true);
    }
  }
  return <>
    <button type="button" onClick={() => {
      setCopied(false); setCopyFailed(false); dialog.current?.showModal();
    }} className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800" data-management-button-tone="success">
      إرسال النص عبر واتساب
    </button>
    <dialog ref={dialog} aria-labelledby={title} dir="rtl"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60">
      <div className="sticky top-0 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
        <h2 id={title} className="font-bold text-lg">كشف واتساب — {shopName}</h2>
        <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" data-management-button-tone="neutral">إغلاق</button>
      </div>
      <div className="space-y-3 p-5">
        <p className="text-sm text-slate-600">راجع الكشف واختر المستلم الصحيح في واتساب. لن تُرسل الرسالة تلقائيًا.</p>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">لغة الكشف / Statement language</legend>
          <div className="flex flex-wrap gap-2">
            {([["both", "العربية والإنجليزية"], ["ar", "العربية"], ["en", "English"]] as const).map(([value, label]) =>
              <button key={value} type="button" aria-pressed={language === value} onClick={() => {
                setLanguage(value); setCopied(false); setCopyFailed(false);
              }} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${language === value
                ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{label}</button>
            )}
          </div>
        </fieldset>
        <textarea readOnly value={message} dir={language === "en" ? "ltr" : "rtl"} rows={12} aria-label="نص الكشف"
          className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm leading-relaxed" />
        {!linkUsable && <p className="text-sm text-amber-800">الكشف طويل؛ اختر لغة واحدة أو انسخه والصقه في واتساب يدويًا حتى لا يُقتطع.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {linkUsable && <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
            className="rounded-lg bg-green-700 px-4 py-2.5 text-sm font-semibold text-white">فتح واتساب واختيار المستلم</a>}
          <button type="button" onClick={() => void copyMessage()}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold">نسخ الكشف</button>
        </div>
        {copied && <p role="status" className="text-sm text-green-700">تم النسخ.</p>}
        {copyFailed && <p role="status" className="text-sm text-amber-800">حدد النص وانسخه يدويًا.</p>}
      </div>
    </dialog>
  </>;
}

export default function ShopStatementActions({ shopName, messages, reportHref, report }: { shopName: string; messages: StatementMessages; reportHref: string; report: ShopStatement }) {
  return <div className="mt-4 flex flex-wrap gap-2">
    <a href={reportHref} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700">
      طباعة الكشف
    </a>
    <PdfStatementAction report={report} mode="share" />
    <WhatsAppStatement shopName={shopName} messages={messages} />
  </div>;
}

export function PrintStatementButton({ report }: { report: ShopStatement }) {
  return <PdfStatementAction report={report} mode="print" />;
}
