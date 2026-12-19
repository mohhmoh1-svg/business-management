import Link from "next/link";
import { notFound } from "next/navigation";
import { requireBusinessManager, readBusinessWorkspace, type BusinessWorkspace } from "../../../../lib/business-financial";
import { shopStatement, reportMoney, statementMessages, type ShopStatement } from "../../../../lib/business-shop-report";
import { PrintStatementButton, WhatsAppStatement } from "../ShopStatementActions";
import PdfStatementAction from "../PdfStatementAction";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "كشف المدفوع والمتبقي | Payment Statement", robots: { index: false, follow: false } };

function Amount({ value }: { value: string }) {
  return <span dir="ltr" className="whitespace-nowrap tabular-nums">{reportMoney(value)}</span>;
}

function DualText({ ar, en }: { ar: string; en: string }) {
  return <><span dir="auto">{ar}</span>{ar !== en &&
    <span lang="en" dir="auto" className="block text-[0.85em] font-normal leading-tight">{en}</span>}</>;
}

export default async function FinancialReportPage({ searchParams }: {
  searchParams: Promise<{ month?: string | string[]; shop?: string | string[] }>;
}) {
  const identity = await requireBusinessManager();
  const { month, shop: code } = await searchParams;
  if (typeof month !== "string" || !/^[2-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(month) ||
      (code !== "bakery" && code !== "coldstore")) notFound();

  const back = "/dashboard/financial?" + new URLSearchParams({month, shop: code}).toString();
  let report: ShopStatement | null;
  try {
    const data: BusinessWorkspace = await readBusinessWorkspace(identity, month);
    const shop = data.shops.find(s => s.code === code);
    report = shop ? shopStatement(data, shop) : null;
  } catch {
    return <main dir="rtl" className="p-6">
      <Link href={back} className="text-blue-700 underline">العودة إلى الإدارة المالية</Link>
      <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        تعذر التحقق من الكشف المالي. لم تُعرض مبالغ غير مؤكدة؛ حدّث الصفحة وأعد المحاولة.
      </p>
    </main>;
  }
  if (!report) return <main dir="rtl" className="p-6">
    <Link href={back} className="text-blue-700 underline">العودة إلى الإدارة المالية</Link>
    <p className="mt-5">لم يُنشأ شهر لهذا المحل بعد.</p>
  </main>;

  return <main dir="rtl" className="min-h-screen bg-slate-100 p-4 text-slate-900 print:min-h-0 print:bg-white print:p-0 print:text-black">
    <style>{`@media print {
      @page { size: A4 portrait; margin: 12mm; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; }
    }`}</style>
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link href={back} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm">العودة إلى الإدارة المالية</Link>
        <PrintStatementButton report={report} />
        <PdfStatementAction report={report} mode="share" />
        <WhatsAppStatement shopName={report.shopName} messages={statementMessages(report)} />
      </div>
      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="mb-5 border-b-2 border-slate-900 pb-4">
          <h1 className="text-2xl font-bold"><DualText ar={"كشف المدفوع والمتبقي — " + report.shopName}
            en={"Payment Statement — " + report.shopNameEn}/></h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <span>الشهر / Month: <b dir="ltr">{report.month}</b></span>
            <span>حتى تاريخ / As of: <b dir="ltr">{report.asOf}</b></span>
            <span>{report.periodStatus === "open" ? "شهر مفتوح / Open" : "شهر مغلق / Closed"}</span>
          </div>
        </header>
        <div className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-3 print:grid-cols-3">
          {[
            ["إجمالي المستحق", "Total due", report.due],
            ["إجمالي المدفوع فعليًا", "Total paid", report.paid],
            ["إجمالي المتبقي للسداد", "Total outstanding", report.remaining],
          ].map(([label, english, value]) => <div key={label} className="rounded-lg border border-slate-300 p-3">
            <div className="text-sm"><DualText ar={label} en={english}/></div>
            <p className="mt-1 text-lg font-bold"><Amount value={value}/> <span dir="ltr" className="text-xs">BHD</span></p>
          </div>)}
        </div>
        <h2 className="mb-2 font-bold"><DualText ar="تفصيل المستحقات (د.ب)" en="Obligation details (BHD)"/></h2>
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-right text-sm print:text-[11px]">
            <thead className="bg-slate-100 print:bg-white">
              <tr>{[["البند","Item"],["المستحق","Due"],["المدفوع","Paid"],["المتبقي","Outstanding"]].map(([ar,en]) => <th key={ar} scope="col" className="border border-slate-300 p-2"><DualText ar={ar} en={en}/></th>)}</tr>
            </thead>
            <tbody>{report.rows.map(row => <tr key={row.id}>
              <td className="border border-slate-300 p-2"><DualText ar={row.label} en={row.labelEn}/><span className="block text-xs text-slate-500 print:text-black"><DualText ar={row.category} en={row.categoryEn}/></span></td>
              <td className="border border-slate-300 p-2"><Amount value={row.due}/></td>
              <td className="border border-slate-300 p-2"><Amount value={row.paid}/></td>
              <td className="border border-slate-300 p-2"><Amount value={row.remaining}/></td>
            </tr>)}
            {!report.rows.length && <tr><td colSpan={4} className="border border-slate-300 p-2"><DualText ar="لا توجد مستحقات مسجلة." en="No obligations recorded."/></td></tr>}
            <tr className="font-bold"><td className="border border-slate-300 p-2"><DualText ar="الإجمالي" en="Total"/></td>
              <td className="border border-slate-300 p-2"><Amount value={report.due}/></td>
              <td className="border border-slate-300 p-2"><Amount value={report.paid}/></td>
              <td className="border border-slate-300 p-2"><Amount value={report.remaining}/></td></tr></tbody>
          </table>
        </div>
        <section className="mt-6">
          <h2 className="mb-2 font-bold"><DualText ar="الدفعات المسجلة فعليًا (د.ب)" en="Recorded payments (BHD)"/></h2>
          {report.payments.length ? <table className="w-full border-collapse text-right text-sm print:text-[11px]">
            <thead><tr>{[["البند","Item"],["تاريخ السداد","Payment date"],["المبلغ","Amount"]].map(([ar,en]) => <th key={ar} scope="col" className="border border-slate-300 p-2"><DualText ar={ar} en={en}/></th>)}</tr></thead>
            <tbody>{report.payments.map(p => <tr key={p.id}>
              <td className="border border-slate-300 p-2"><DualText ar={p.label} en={p.labelEn}/></td>
              <td className="border border-slate-300 p-2"><span dir="ltr">{p.date}</span></td>
              <td className="border border-slate-300 p-2"><Amount value={p.amount}/></td>
            </tr>)}</tbody>
          </table> : <p className="text-sm"><DualText ar="لا توجد دفعات مسجلة لهذا الشهر." en="No payments recorded for this month."/></p>}
        </section>
      </article>
    </div>
  </main>;
}
