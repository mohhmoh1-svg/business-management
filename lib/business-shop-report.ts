import type { BusinessWorkspace, Shop } from "./business-financial";

type ReportRow = {
  id: string; label: string; labelEn: string; category: string; categoryEn: string; due: string; paid: string; remaining: string;
};
type ReportPayment = { id: string; label: string; labelEn: string; date: string; amount: string };
export type ShopStatement = {
  shopName: string; shopNameEn: string; shopCode: string; month: string; asOf: string; periodStatus: "open" | "closed";
  due: string; paid: string; remaining: string; rows: ReportRow[]; payments: ReportPayment[];
};

// Use integer fils, never floating-point addition, for validation and presentation.
function fils(value: string): bigint {
  if (typeof value !== "string") throw new Error("Invalid report amount");
  const m = /^(\d{1,30})(?:\.(\d{1,3}))?$/.exec(value);
  if (!m) throw new Error("Invalid report amount");
  return BigInt(m[1]) * BigInt(1000) + BigInt((m[2] ?? "").padEnd(3, "0"));
}
export function reportMoney(value: string): string {
  const n = fils(value);
  return (n / BigInt(1000)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    "." + (n % BigInt(1000)).toString().padStart(3, "0");
}
function compactLabel(value: string): string {
  // Prevent labels with line breaks/formatting controls from disguising message totals.
  return value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();
}
// Translate the standard labels only; never infer the meaning of a custom item.
const categoryTranslations = new Map<string, string>([
  ["electricity", "Electricity"], ["insurance", "Social insurance"],
  ["lmra", "Labour Market Regulatory Authority (LMRA)"], ["bill_clearance", "Bill processing"],
  ["rent", "Rent"], ["worker_services", "Worker services"], ["salary", "Worker salaries"],
  ["salary_clearance", "Salary processing"], ["other", "Other expenses"],
]);
const itemTranslations = new Map<string, string>([
  ["فاتورة الكهرباء", "Electricity bill"],
  ["الاشتراكات الاعتيادية", "Regular contributions"],
  ["التأمين ضد التعطل", "Unemployment contributions"],
  ["مكافأة نهاية الخدمة لغير البحرينيين", "Non-Bahraini end-of-service contributions"],
  ["تعديل التأمينات", "Social insurance adjustment"],
  ["الرسوم الشهرية لهيئة تنظيم سوق العمل", "Monthly LMRA fees"],
  ["تعديل سوق العمل", "LMRA adjustment"],
  ["تعديل رسوم سوق العمل", "LMRA adjustment"],
  ["تعديل رسوم هيئة تنظيم سوق العمل", "LMRA adjustment"],
  ["تخليص الكهرباء والتأمينات وسوق العمل", "Electricity, insurance and LMRA processing"],
  ["الإيجار الشهري", "Monthly rent"],
  ["خدمات العمال الشهرية", "Monthly worker services"],
  ["تخليص الرواتب", "Salary processing"],
  ["مصروفات أخرى", "Other expenses"],
]);
function englishLabel(label: string): string {
  if (label.startsWith("راتب ")) return "Salary – " + label.slice("راتب ".length);
  return itemTranslations.get(label) ?? label;
}
function shopEnglishName(shop: Shop): string {
  if (shop.code === "bakery") return "Bakery";
  if (shop.code === "coldstore") return "Cold Store";
  return compactLabel(shop.name);
}
export function shopStatement(data: BusinessWorkspace, shop: Shop): ShopStatement | null {
  const period = data.periods.find(p => p.shop_id === shop.id);
  const totals = data.summary.find(s => s.shop_id === shop.id);
  if (!period) return null;
  if (!totals || totals.period_id !== period.id || period.month_start !== data.month ||
      (period.status !== "open" && period.status !== "closed")) throw new Error("Report period mismatch");

  const source = data.obligations.filter(o => o.shop_id === shop.id && o.period_id === period.id);
  const posted = data.bill_payments.filter(p => p.shop_id === shop.id && p.period_id === period.id && p.voided_at === null);
  const paidByRow = new Map<string, bigint>();
  for (const p of posted) {
    if (!source.some(o => o.id === p.obligation_id)) throw new Error("Report payment mismatch");
    const amount = fils(p.amount);
    if (amount <= BigInt(0)) throw new Error("Invalid report payment");
    paidByRow.set(p.obligation_id, (paidByRow.get(p.obligation_id) ?? BigInt(0)) + amount);
  }
  let due = BigInt(0), paid = BigInt(0), remaining = BigInt(0);
  const rows = source.map(o => {
    const d = fils(o.amount), p = fils(o.paid_amount), r = fils(o.remaining_amount);
    if (d !== p + r || p !== (paidByRow.get(o.id) ?? BigInt(0))) throw new Error("Report row mismatch");
    due += d; paid += p; remaining += r;
    const label = compactLabel(o.label);
    const category = compactLabel(o.category_name);
    return { id: o.id, label, labelEn: englishLabel(label), category,
      categoryEn: categoryTranslations.get(o.category_code) ?? category,
      due: o.amount, paid: o.paid_amount, remaining: o.remaining_amount };
  });
  if (due !== fils(totals.total_due) || paid !== fils(totals.total_paid) ||
      remaining !== fils(totals.remaining_to_pay)) throw new Error("Report totals mismatch");

  return {
    shopName: compactLabel(shop.name), shopNameEn: shopEnglishName(shop), shopCode: shop.code, month: data.month.slice(0, 7),
    asOf: data.today, periodStatus: period.status,
    due: totals.total_due, paid: totals.total_paid, remaining: totals.remaining_to_pay,
    rows, payments: posted.map(p => ({ id: p.id, label: compactLabel(p.obligation_label), labelEn: englishLabel(compactLabel(p.obligation_label)), date: p.paid_on, amount: p.amount }))
  };
}

export type StatementLanguage = "ar" | "en" | "both";
export type StatementMessages = Record<StatementLanguage, string>;

export function statementMessage(report: ShopStatement, language: StatementLanguage = "both"): string {
  // A separate message for precisely one shop. No account numbers, payment references,
  // worker permit information, session identifiers, or funding receipts.
  const translate = (ar: string, en: string) =>
    language === "ar" ? ar : language === "en" ? en : ar === en ? ar : ar + " / " + en;
  const expectedName = report.shopCode === "bakery" ? "الخباز" :
    report.shopCode === "coldstore" ? "البرادة" : report.shopName;
  const englishName = report.shopName === expectedName || report.shopName === report.shopNameEn
    ? report.shopNameEn : report.shopNameEn + " (" + report.shopName + ")";
  const shopName = language === "ar" ? report.shopName : language === "en" ? englishName :
    translate(report.shopName, report.shopNameEn);
  const currency = language === "ar" ? "د.ب" : "BHD";
  const money = (value: string) => reportMoney(value) + " " + currency;
  const lines = [
    translate("كشف المدفوع والمتبقي", "Payment Statement") + " — " + shopName,
    translate("الشهر", "Month") + ": " + report.month + " | " + translate("حتى", "As of") + ": " + report.asOf,
    translate("إجمالي المستحق", "Total due") + ": " + money(report.due),
    translate("إجمالي المدفوع فعليًا", "Total paid") + ": " + money(report.paid),
    translate("إجمالي المتبقي للسداد", "Total outstanding") + ": " + money(report.remaining),
    "", translate("البنود", "Items") + " (" + translate("المستحق", "Due") + " | " +
      translate("المدفوع", "Paid") + " | " + translate("المتبقي", "Outstanding") + "):"
  ];
  for (const row of report.rows) {
    const english = row.labelEn === row.label && row.categoryEn !== row.category
      ? row.categoryEn + " – " + row.label : row.labelEn;
    const label = language === "both" && row.labelEn === row.label ? row.label + " (" + row.categoryEn + ")" :
      translate(row.label, english);
    lines.push(label + " — " + reportMoney(row.due) + " / " +
      reportMoney(row.paid) + " / " + reportMoney(row.remaining) + " " + currency);
  }
  if (!report.rows.length) lines.push(translate("لا توجد مستحقات مسجلة.", "No obligations recorded."));
  return lines.join("\n");
}

export function statementMessages(report: ShopStatement): StatementMessages {
  return { ar: statementMessage(report, "ar"), en: statementMessage(report, "en"), both: statementMessage(report, "both") };
}
