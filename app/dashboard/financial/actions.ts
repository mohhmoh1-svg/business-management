"use server";

import { revalidatePath } from "next/cache";
import {
  businessWritesEnabled, performBusinessOperation, requireBusinessManager,
  copyBusinessMonth, MonthlyCopyBlocked,
} from "../../../lib/business-financial";
import { parseCopyRequest } from "../../../lib/business-month-copy";

export type ActionResult = {
  status: "success" | "rejected" | "uncertain";
  message: string;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const amountPattern = /^(0|[1-9][0-9]{0,8})(\.[0-9]{1,3})?$/;
const signedAmountPattern = /^-?(0|[1-9][0-9]{0,8})(\.[0-9]{1,3})?$/;
type Payload = Record<string, string | boolean | null>;
class InvalidForm extends Error {}

function parsePayload(operation: string, form: FormData): Payload {
  function field(name: string, min: number, max: number): string {
    const values = form.getAll(name);
    if (values.length > 1 || (values.length && typeof values[0] !== "string")) {
      throw new InvalidForm("بيانات مكررة أو غير صالحة.");
    }
    const value = String(values[0] ?? "").trim();
    if (value.length < min || value.length > max) {
      throw new InvalidForm("يرجى استكمال الحقول المطلوبة والتحقق من طول النص.");
    }
    return value;
  }
  function id(name: string, optional = false): string | null {
    const value = field(name, 0, 36);
    if (!value && optional) return null;
    if (!uuidPattern.test(value)) throw new InvalidForm("المعرّف غير صالح.");
    return value.toLowerCase();
  }
  function integer(name: string, max: number): string {
    const value = field(name, 1, 9);
    if (!/^[1-9][0-9]*$/.test(value) || Number(value) > max) {
      throw new InvalidForm("العدد غير صالح.");
    }
    return value;
  }
  function date(name: string, optional = false): string | null {
    const value = field(name, 0, 10);
    if (!value && optional) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new InvalidForm("اختر تاريخًا صالحًا.");
    const parsed = new Date(value + "T00:00:00Z");
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      throw new InvalidForm("اختر تاريخًا صالحًا.");
    }
    return value;
  }
  function amount(name: string, opts: { optional?: boolean; signed?: boolean; positive?: boolean } = {}): string | null {
    const value = field(name, 0, 14);
    if (!value && opts.optional) return null;
    if (!(opts.signed ? signedAmountPattern : amountPattern).test(value)
        || (opts.positive && Number(value) <= 0)) {
      throw new InvalidForm("أدخل مبلغًا صالحًا بالدينار، بحد أقصى ثلاث منازل عشرية.");
    }
    return value;
  }
  function confirmed() {
    if (field("confirm", 0, 3) !== "yes") throw new InvalidForm("يلزم تأكيد العملية.");
  }
  const optional = (name: string, max: number) => field(name, 0, max) || null;
  const reason = () => field("reason", 3, 500);
  const revision = () => integer("revision", 999999999);
  switch (operation) {
    case "update_shop":
      return { id: id("id"), revision: revision(), name: field("name", 1, 120),
        electricity_account_no: optional("electricity_account_no", 40),
        insurance_registration_no: optional("insurance_registration_no", 40),
        insurance_account_no: optional("insurance_account_no", 40) };
    case "save_worker": {
      const workerId = id("id", true);
      const status = field("active", 1, 5);
      if (status !== "true" && status !== "false") throw new InvalidForm("حالة العامل غير صالحة.");
      return { id: workerId, ...(workerId ? { revision: revision() } : {}),
        shop_id: id("shop_id"), full_name: field("full_name", 1, 160),
        permit_renewal_date: date("permit_renewal_date", true),
        standard_salary: amount("standard_salary", { optional: true }), active: status === "true" };
    }
    case "open_month": {
      const month = date("month_start");
      if (!month || !month.endsWith("-01")) throw new InvalidForm("اختر شهرًا صالحًا.");
      return { shop_id: id("shop_id"), month_start: month };
    }
    case "save_obligation": {
      const obligationId = id("id", true);
      const category = field("category_code", 1, 40);
      if (!/^[a-z][a-z0-9_]{1,39}$/.test(category)) throw new InvalidForm("اختر التصنيف.");
      const worker = id("worker_id", true);
      if (category === "salary" && !worker) throw new InvalidForm("اختر العامل المرتبط بالراتب.");
      return { id: obligationId, ...(obligationId ? { revision: revision() } : {}),
        period_id: id("period_id"), category_code: category, worker_id: worker,
        label: field("label", 1, 200), quantity: integer("quantity", 10000),
        unit_amount: amount("unit_amount"), adjustment_amount: amount("adjustment_amount", {signed:true}),
        due_on: date("due_on", true), notes: optional("notes", 1000) };
    }
    case "delete_obligation":
      confirmed();
      return { id: id("id"), revision: revision(), reason: reason() };
    case "record_funding":
      confirmed();
      return { period_id: id("period_id"), received_on: date("received_on"),
        amount: amount("amount", { positive: true }), reference_no: optional("reference_no", 120),
        notes: optional("notes", 1000) };
    case "record_payment":
      confirmed();
      return { obligation_id: id("obligation_id"), paid_on: date("paid_on"),
        amount: amount("amount", { positive: true }), reference_no: optional("reference_no", 120),
        notes: optional("notes", 1000) };
    case "cancel_funding":
    case "cancel_payment":
      confirmed();
      return { id: id("id"), reason: reason() };
    default:
      throw new InvalidForm("الإجراء غير متاح.");
  }
}

const knownErrors: Record<string, string> = {
  "Shop changed; refresh before saving": "تغيرت بيانات المحل. أغلق النافذة وحدّث الصفحة.",
  "Worker changed; refresh before saving": "تغيرت بيانات العامل. أغلق النافذة وحدّث الصفحة.",
  "Obligation changed; refresh before saving": "تغيرت بيانات المستحق. أغلق النافذة وحدّث الصفحة.",
  "Obligation missing or changed": "المستحق غير موجود أو تغير. حدّث الصفحة.",
  "This shop month already exists": "الشهر موجود بالفعل. حدّث الصفحة.",
  "Payment exceeds outstanding obligation": "المبلغ يتجاوز المتبقي للسداد. تحقق من المبلغ.",
  "Obligation amount cannot be negative": "إجمالي المستحق لا يمكن أن يكون سالبًا.",
  "Obligation cannot be reduced below active payments": "لا يمكن خفض المستحق عن مجموع المدفوعات السارية.",
  "Obligation has payment history and cannot be deleted": "لا يمكن حذف مستحق له سجل سداد.",
  "Obligation category and worker cannot change after payment history": "لا يمكن تغيير التصنيف أو العامل بعد تسجيل السداد.",
  "Monthly period is not open": "الشهر غير مفتوح.",
  "Open monthly period required": "اختر شهرًا مفتوحًا.",
  "Invalid bill payment": "بيانات السداد غير صالحة، أو تاريخ السداد مستقبلي.",
  "Invalid funding receipt": "بيانات الاستلام غير صالحة، أو تاريخ الاستلام مستقبلي.",
  "Active receipt not found": "المقبوض غير موجود أو ملغى بالفعل.",
  "Active payment not found": "المدفوع غير موجود أو ملغى بالفعل.",
  "Request identifier already used": "رُفض طلب مكرر بمحتوى مختلف. تحقق من السجلات قبل أي تسجيل جديد.",
};

export async function runBusinessAction(operation: string, requestId: string, form: FormData): Promise<ActionResult> {
  if (!businessWritesEnabled()) return { status:"rejected", message:"التسجيل غير مفعّل." };
  if (typeof requestId !== "string" || !uuidPattern.test(requestId) || !(form instanceof FormData)) {
    return {status:"rejected", message:"الطلب غير صالح."};
  }
  let payload: Payload;
  try {
    payload = parsePayload(operation, form);
  } catch (error) {
    return {status:"rejected", message:error instanceof InvalidForm ? error.message : "بيانات غير صالحة."};
  }
  // A fresh live session is required on every mutation; the DB additionally
  // verifies the opaque session cookie and the current manager authorizations.
  const identity = await requireBusinessManager();
  try {
    await performBusinessOperation(identity, requestId, operation, payload);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error && typeof error.code === "string"
      ? error.code : "";
    const message = error instanceof Error ? error.message : "";
    if (code === "42501") return {status:"rejected", message:"لا تتوفر صلاحية التسجيل. تحقق من تسجيل الدخول."};
    if (code === "P0001" && message in knownErrors) {
      return {status: message === "Request identifier already used" ? "uncertain" : "rejected",
        message:knownErrors[message]};
    }
    if (/^(22|23)/.test(code) || code === "P0001") {
      return {status:"rejected", message:"رفضت قاعدة البيانات العملية. تحقق من الحقول وحالة الشهر."};
    }
    console.error("Business operation outcome uncertain", /^[A-Z0-9_]{2,30}$/.test(code) ? code : "UNAVAILABLE");
    return {status:"uncertain", message:"تعذر التأكد من نتيجة الطلب. أعد محاولة الطلب نفسه أو حدّث الصفحة للتحقق قبل تسجيل عملية جديدة."};
  }
  try { revalidatePath("/dashboard/financial"); } catch { /* confirmed DB result; client refreshes */ }
  return {status:"success", message:"تم حفظ العملية بنجاح."};
}


export async function createReviewedNextMonth(requestId:string,raw:unknown):Promise<ActionResult & {month?:string}> {
  if(!businessWritesEnabled()||typeof requestId!=="string"||!uuidPattern.test(requestId))
    return {status:"rejected",message:"الطلب غير صالح أو التسجيل غير مفعّل."};
  const request=parseCopyRequest(raw);
  if(!request) return {status:"rejected",message:"تحقق من اختيار البنود والمبالغ والتواريخ والتأكيد."};
  const identity=await requireBusinessManager();
  let month:string;
  try {
    month=await copyBusinessMonth(identity,requestId,request);
  } catch(error) {
    if(error instanceof MonthlyCopyBlocked) return {status:"rejected",message:error.message};
    console.error("Monthly copy outcome uncertain");
    return {status:"uncertain",message:"تعذر التأكد من نتيجة الإنشاء. اعرض الشهر التالي للتحقق قبل محاولة الإنشاء مرة أخرى."};
  }
  try {revalidatePath("/dashboard/financial");} catch {/* DB already committed */}
  return {status:"success",message:"تم إنشاء مستحقات الشهر بعد المراجعة، دون تسجيل استلام أو سداد.",month};
}
