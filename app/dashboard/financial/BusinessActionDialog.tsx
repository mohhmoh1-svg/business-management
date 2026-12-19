"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { runBusinessAction, type ActionResult } from "./actions";

export type DialogField = {
  name: string;
  label: string;
  type?: "text" | "date" | "number" | "money" | "signed-money" | "select" | "textarea";
  value?: string;
  required?: boolean;
  maxLength?: number;
  minLength?: number;
  min?: string;
  max?: string;
  options?: { value: string; label: string }[];
  hint?: string;
};
type Props = {
  title: string;
  button: string;
  operation: string;
  fixed?: Record<string, string>;
  fields?: DialogField[];
  context?: string;
  confirm?: string;
  danger?: boolean;
  submitLabel?: string;
};

function Field({ field }: { field: DialogField }) {
  const id = useId();
  const cls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus:outline-2 focus:outline-blue-600";
  const common = { id, name:field.name, defaultValue:field.value ?? "", required:field.required, className:cls };
  const monetary = field.type === "money" || field.type === "signed-money";
  return <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{field.label}</label>
    {field.type === "select" ? <select {...common}>
      {field.options?.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select> : field.type === "textarea" ? <textarea {...common} rows={3} maxLength={field.maxLength} minLength={field.minLength}/>
    : <input {...common}
        type={monetary ? "text" : field.type ?? "text"}
        dir={monetary || field.type === "number" || field.type === "date" ? "ltr" : "auto"}
        inputMode={monetary ? "decimal" : field.type === "number" ? "numeric" : undefined}
        pattern={monetary ? (field.type === "signed-money" ? "-?" : "") + "(0|[1-9][0-9]{0,8})([.][0-9]{1,3})?" : undefined}
        maxLength={monetary ? 14 : field.maxLength}
        minLength={field.minLength}
        step={field.type === "number" ? "1" : undefined}
        min={field.min} max={field.max}
      />}
    {field.hint && <p className="mt-1 text-xs text-slate-500">{field.hint}</p>}
  </div>;
}

export default function BusinessActionDialog({
  title, button, operation, fixed = {}, fields = [], context, confirm, danger, submitLabel = "حفظ",
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const request = useRef("");
  const saved = useRef<FormData | null>(null);
  const busy = useRef(false);
  const router = useRouter();
  const heading = useId();
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const locked = pending || result?.status === "uncertain" || result?.status === "success";

  function open() {
    if (busy.current) return;
    // Only generated in the browser, once per dialog operation.
    request.current = crypto.randomUUID();
    saved.current = null;
    setResult(null);
    form.current?.reset();
    dialog.current?.showModal();
  }
  function close() {
    if (busy.current || result?.status === "uncertain") return;
    dialog.current?.close();
  }
  async function send(data: FormData) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setResult(null);
    saved.current = data;
    try {
      const outcome = await runBusinessAction(operation, request.current, data);
      setResult(outcome);
      if (outcome.status === "success") router.refresh();
    } catch {
      setResult({status:"uncertain", message:"تعذر التأكد من نتيجة الطلب. أعد نفس الطلب أو حدّث الصفحة للتحقق قبل تسجيل عملية أخرى."});
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || busy.current) return;
    void send(new FormData(event.currentTarget));
  }

  return <>
    <button type="button" onClick={open}
      className={`rounded-lg px-3 py-2 text-xs font-semibold sm:text-sm ${danger ? "border border-red-200 text-red-700 hover:bg-red-50" : "bg-blue-700 text-white hover:bg-blue-800"}`}>
      {button}
    </button>
    <dialog ref={dialog} aria-labelledby={heading} dir="rtl"
      onCancel={event => { if (busy.current || result?.status === "uncertain") event.preventDefault(); }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
        <h2 id={heading} className="text-xl font-bold">{title}</h2>
        <button type="button" onClick={close} disabled={pending || result?.status === "uncertain"}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40" data-management-button-tone="neutral">إغلاق</button>
      </div>
      <form ref={form} onSubmit={submit} className="space-y-4 p-5">
        {context && <p className="whitespace-pre-line rounded-lg bg-blue-50 p-3 text-sm text-blue-950">{context}</p>}
        <fieldset disabled={locked} className="space-y-4 disabled:opacity-70">
          {Object.entries(fixed).map(([k,v]) => <input key={k} type="hidden" name={k} value={v}/>)}
          {fields.map(field => <Field key={field.name} field={field}/>)}
          {confirm && <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            <input type="checkbox" name="confirm" value="yes" required className="mt-1 size-4 shrink-0"/>
            <span>{confirm}</span>
          </label>}
        </fieldset>
        {result && <p role="status" className={`rounded-lg border p-3 text-sm ${result.status === "success" ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>{result.message}</p>}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          {result?.status === "uncertain" ? <>
            <button type="button" disabled={pending} onClick={() => saved.current && void send(saved.current)}
              className="rounded-lg bg-blue-700 px-4 py-2.5 text-white">إعادة نفس الطلب</button>
            <button type="button" onClick={() => window.location.reload()}
              className="rounded-lg border border-slate-300 px-4 py-2.5" data-management-button-tone="neutral">تحديث الصفحة للتحقق</button>
          </> : result?.status === "success" ? <button type="button" onClick={close} className="rounded-lg bg-green-700 px-4 py-2.5 text-white">تم</button>
          : <>
            <button type="submit" disabled={pending}
              className={`rounded-lg px-5 py-2.5 font-semibold text-white disabled:opacity-50 ${danger ? "bg-red-700" : "bg-blue-700"}`}>
              {pending ? "جارٍ الحفظ..." : submitLabel}
            </button>
            <button type="button" disabled={pending} onClick={close} className="rounded-lg bg-slate-100 px-4 py-2.5 disabled:opacity-50" data-management-button-tone="neutral">إلغاء</button>
          </>}
        </div>
      </form>
    </dialog>
  </>;
}
