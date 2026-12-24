import Link from "next/link";
import type { ReactNode } from "react";
import BusinessMonthCopyDialog from "./BusinessMonthCopyDialog";
import ShopStatementActions from "./ShopStatementActions";
import { shopStatement, statementMessages, type ShopStatement } from "../../../lib/business-shop-report";
import { followingMonth, type PreviewShop } from "../../../lib/business-month-copy";
import { EditShop, WorkerForm, OpenMonth, ObligationForm, DeleteObligation, FundingForm, PaymentForm, CancelEntry } from "./BusinessForms";
import {
  readBusinessWorkspace, requireBusinessManager, validateMonth, businessWritesEnabled, monthCopyPreview, canPopulateBusinessMonth,
  type BusinessWorkspace, type Shop, type Totals,
} from "../../../lib/business-financial";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function previousBusinessMonth(month: string): string | null {
  const [year, number] = month.split("-").map(Number);
  const previous = number===1
    ? `${year-1}-12`
    : `${year}-${String(number-1).padStart(2,"0")}`;
  return /^[2-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(previous) &&
    followingMonth(previous)===month ? previous : null;
}

function money(value: string | null | undefined) {
  if (value == null) return "—";
  const match = /^(-?)(\d+)(?:\.(\d{1,3}))?$/.exec(value);
  if (!match) return "—";
  const [, sign, integer, fraction = ""] = match;
  return sign + integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + fraction.padEnd(3, "0");
}
function dateText(date: string | null) {
  if (!date) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "—";
}
function Bhd({ value }: { value: string | null | undefined }) {
  return <span dir="ltr" className="whitespace-nowrap tabular-nums">{money(value)} <span className="text-xs font-normal text-slate-500">د.ب</span></span>;
}
function MoneyCard({ title, value, color }: { title: string; value: string | null | undefined; color?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-600">{title}</p>
      <p className={`mt-3 text-xl font-bold sm:text-2xl ${color ?? "text-slate-900"}`}><Bhd value={value}/></p>
    </div>
  );
}
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section id={id} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
    <h2 className="mb-5 text-xl font-bold text-slate-900">{title}</h2>{children}
  </section>;
}
function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{children}</p>;
}
function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-lg border border-slate-200">
    <table className="min-w-full text-right text-sm">
      <thead className="bg-slate-100 text-slate-700"><tr>{headers.map(h => <th key={h} className="whitespace-nowrap px-3 py-3 font-semibold">{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-200">{children}</tbody>
    </table>
  </div>;
}
function Cell({ children }: { children: ReactNode }) {
  return <td className="px-3 py-3 align-top">{children}</td>;
}
function ShopCard({ shop, data, canWrite }: { shop: Shop; data: BusinessWorkspace; canWrite: boolean }) {
  const stats = data.summary.find(s => s.shop_id === shop.id);
  const workerCount = data.workers.filter(w => w.shop_id === shop.id && w.active).length;
  let statement: ShopStatement | null = null;
  let reportUnavailable = false;
  try {
    statement = shopStatement(data, shop);
  } catch {
    reportUnavailable = true;
  }
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <h3 className="text-xl font-bold">{shop.name}</h3>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
          {stats?.period_id ? (stats.period_status === "open" ? "شهر مفتوح" : "شهر مغلق") : "لم يُنشأ شهر"}
        </span>
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-500">رقم حساب الكهرباء</dt><dd dir="ltr" className="mt-1 text-right font-semibold">{shop.electricity_account_no ?? "—"}</dd></div>
        <div><dt className="text-slate-500">رقم تسجيل التأمينات</dt><dd dir="ltr" className="mt-1 text-right font-semibold">{shop.insurance_registration_no ?? "—"}</dd></div>
        <div><dt className="text-slate-500">حساب التأمينات</dt><dd dir="ltr" className="mt-1 text-right font-semibold">{shop.insurance_account_no ?? "—"}</dd></div>
        <div><dt className="text-slate-500">العمال النشطون المسجلون</dt><dd className="mt-1 font-semibold">{workerCount}</dd></div>
      </dl>
      {canWrite && <div className="mt-4 flex flex-wrap gap-2"><EditShop shop={shop}/></div>}
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
        {([
          ["المستحق المسجل","total_due"],["المستلم","total_received"],["المدفوع فعليًا","total_paid"],
          ["المتبقي للاستلام","remaining_to_receive"],["المتبقي للسداد","remaining_to_pay"],["رصيد الأموال المستلمة","funds_balance"]
        ] as [string, keyof Totals][]).map(([title,key]) => <div key={key} className="rounded-lg bg-slate-50 p-3">
          <p className="text-xs text-slate-600">{title}</p><p className="mt-2 font-bold"><Bhd value={stats?.period_id ? stats[key] : null}/></p>
        </div>)}
      </div>
      {statement && <ShopStatementActions report={statement} shopName={statement.shopName} messages={statementMessages(statement)}
        reportHref={"/dashboard/financial/report?" + new URLSearchParams({month: statement.month, shop: statement.shopCode}).toString()}/>}
      {reportUnavailable && <p role="status" className="mt-3 text-sm text-amber-800">تعذر التحقق من الكشف؛ يرجى تحديث الصفحة.</p>}
    </div>
  );
}

export default async function BusinessFinancialPage({ searchParams }: {
  searchParams: Promise<{ month?: string | string[]; shop?: string | string[] }>;
}) {
  const params = await searchParams;
  const month = validateMonth(params.month);
  const shopFilter = params.shop === "bakery" || params.shop === "coldstore" ? params.shop : "all";
  const identity = await requireBusinessManager();
  let data: BusinessWorkspace;
  try {
    data = await readBusinessWorkspace(identity, month);
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err && typeof err.code === "string" && /^[A-Z0-9_]{2,30}$/.test(err.code) ? err.code : "UNAVAILABLE";
    console.error("Business workspace unavailable", code);
    return (
      <main dir="rtl" className="min-h-screen bg-slate-100 p-6 text-slate-900">
        <Link href="/dashboard" className="text-sm font-semibold text-blue-700">العودة إلى لوحة التحكم</Link>
        <h1 className="mt-6 text-2xl font-bold">الإدارة المالية للأنشطة التجارية</h1>
        <section role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-5 text-red-800">
          تعذر تحميل البيانات المالية. لم يتم اعتبار المستحقات أو الأرصدة صفرًا. يرجى التحقق من تفعيل الاتصال الآمن ثم إعادة المحاولة.
        </section>
      </main>
    );
  }
  const canWrite = data.write_enabled === true && businessWritesEnabled();
  const openPeriod = (id: string) => data.periods.some(p => p.id === id && p.status === "open");
  const shops = data.shops.filter(s => (shopFilter === "all" || s.code === shopFilter) && (s.active || data.periods.some(p => p.shop_id === s.id)));
  const visibleIds = new Set(shops.map(s => s.id));
  const nextMonth = followingMonth(month);
  let copyPreviews: PreviewShop[] = [];
  let copyNotice: string | null = null;
  let nextMonthExists = false;
  if(canWrite && nextMonth && data.obligations.some(o=>visibleIds.has(o.shop_id))) {
    try {
      const nextWorkspace=await readBusinessWorkspace(identity,nextMonth);
      copyPreviews=monthCopyPreview(data,nextWorkspace,Array.from(visibleIds));
      const sourceShops=shops.filter(shop=>shop.active&&data.obligations.some(o=>o.shop_id===shop.id));
      nextMonthExists=sourceShops.length>0&&sourceShops.every(shop=>nextWorkspace.periods.some(p=>p.shop_id===shop.id));
      if(!copyPreviews.length) copyNotice=nextMonthExists
        ? "الشهر التالي موجود بالفعل للمحلات التي لها مستحقات."
        : "لا توجد بنود مؤهلة للنسخ إلى شهر جديد أو مفتوح وفارغ.";
    } catch {
      copyNotice="تعذر التحقق من الشهر التالي. حدّث الصفحة وأعد المحاولة.";
      console.error("Business next-month preview unavailable");
    }
  }
  const previousMonth = previousBusinessMonth(month);
  let previousPreviews: PreviewShop[] = [];
  let previousPreviewFailed = false;
  const emptyShopIds = shops.filter(s=>canPopulateBusinessMonth(data,s.id)).map(s=>s.id);
  if(canWrite && previousMonth && emptyShopIds.length>0) {
    try {
      const previousWorkspace = await readBusinessWorkspace(identity,previousMonth);
      previousPreviews = monthCopyPreview(previousWorkspace,data,emptyShopIds);
    } catch {
      previousPreviewFailed = true;
      console.error("Business previous-month preview unavailable");
    }
  }
  const visiblePeriods = new Set(data.periods.filter(p => visibleIds.has(p.shop_id)).map(p => p.id));
  const workers = data.workers.filter(w => visibleIds.has(w.shop_id));
  const receipts = data.funding_receipts.filter(r => visiblePeriods.has(r.period_id));
  const payments = data.bill_payments.filter(p => visibleIds.has(p.shop_id));
  const total = shopFilter === "all" ? data.grand_total : data.summary.find(s => visibleIds.has(s.shop_id));
  const hasPeriod = visiblePeriods.size > 0;
  const shopName = (id: string) => data.shops.find(s => s.id === id)?.name ?? "—";
  const periodShopName = (periodId: string) => shopName(data.periods.find(p => p.id === periodId)?.shop_id ?? "");
  return (
    <main dir="rtl" className="min-h-screen bg-slate-100 text-slate-900">
      <nav aria-label="التنقل المالي" className="bg-slate-900 text-sm text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2.5 px-5 py-3">
          <Link href="/dashboard" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-blue-500 bg-blue-700 px-4 py-2 font-semibold text-white transition hover:bg-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">لوحة إدارة الأنشطة</Link>
          <a href="#summary" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white transition hover:border-blue-500 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">الملخص المالي</a>
          <a href="#shops" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white transition hover:border-blue-500 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">المحلات</a>
          <a href="#workers" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white transition hover:border-blue-500 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">العمال</a>
          <a href="#obligations" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white transition hover:border-blue-500 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">المستحقات</a>
          <a href="#funding" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white transition hover:border-blue-500 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">المقبوضات</a>
          <a href="#payments" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 font-semibold text-white transition hover:border-blue-500 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">المدفوعات</a>
        </div>
      </nav>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">الإدارة المالية للأنشطة التجارية</h1>
            <p className="mt-2 text-sm text-slate-600">متابعة شهرية للمستحقات والمبالغ المستلمة والسداد الفعلي بالدينار البحريني.</p>
          </div>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">الشهر
              <input name="month" type="month" defaultValue={month} required className="rounded-lg border border-slate-300 bg-white p-2.5" />
            </label>
            <label className="flex flex-col gap-1 text-sm">المحل
              <select name="shop" defaultValue={shopFilter} className="rounded-lg border border-slate-300 bg-white p-2.5">
                <option value="all">جميع المحلات</option>
                {data.shops.filter(s => s.active || data.periods.some(p => p.shop_id === s.id)).map(s => <option key={s.id} value={s.code}>{s.name}</option>)}
              </select>
            </label>
            <button className="rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white">عرض</button>
          </form>
        </header>
        <div role="status" className={`rounded-lg border p-3 text-sm ${canWrite ? "border-green-200 bg-green-50 text-green-900" : "border-blue-200 bg-blue-50 text-blue-900"}`}>
          {canWrite ? "التسجيل مفعّل — المستحقات والمبالغ المستلمة والسداد الفعلي تُسجل بشكل مستقل." : "وضع القراءة — التسجيل غير مفعّل."}
        </div>
        {nextMonth && copyPreviews.length>0 && <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-white p-4">
          <div>
            <h2 className="font-bold">مستحقات الشهر التالي — <span dir="ltr">{nextMonth}</span></h2>
            <p className="mt-1 text-sm text-slate-600">مراجعة ونسخ البنود إلى الشهر التالي إذا لم يُنشأ أو كان مفتوحًا وفارغًا.</p>
          </div>
          <BusinessMonthCopyDialog key={month+":"+shopFilter} source={month} target={nextMonth} previews={copyPreviews} shopFilter={shopFilter}/>
        </section>}
        {nextMonth && copyNotice && <section className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <p>{copyNotice}</p>
          {nextMonthExists && <Link href={"/dashboard/financial?month="+nextMonth+"&shop="+shopFilter}
            className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white">عرض الشهر التالي</Link>}
        </section>}
        <div id="summary" className="scroll-mt-4">
          <h2 className="mb-3 text-lg font-bold">{shopFilter === "all" ? "إجمالي المحلين" : (shops[0]?.name ?? "ملخص المحل")} · <span dir="ltr">{month}</span></h2>
          {!hasPeriod && <p className="mb-3 text-sm text-slate-600">لم تُنشأ مستحقات لهذا الشهر بعد.</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <MoneyCard title="إجمالي المستحقات المسجلة" value={hasPeriod ? total?.total_due : null}/>
            <MoneyCard title="المبالغ المستلمة" value={hasPeriod ? total?.total_received : null} color="text-green-700"/>
            <MoneyCard title="المدفوع فعليًا" value={hasPeriod ? total?.total_paid : null}/>
            <MoneyCard title="المتبقي للاستلام" value={hasPeriod ? total?.remaining_to_receive : null} color="text-amber-700"/>
            <MoneyCard title="المتبقي للسداد" value={hasPeriod ? total?.remaining_to_pay : null} color="text-amber-700"/>
            <MoneyCard title="رصيد الأموال المستلمة (المستلم − المدفوع)" value={hasPeriod ? total?.funds_balance : null}/>
          </div>
          {hasPeriod && total && total.excess_funding !== "0" && Number(total.excess_funding) > 0 &&
            <p className="mt-2 text-sm text-green-700">مبالغ مستلمة فوق المستحقات: <Bhd value={total.excess_funding}/></p>}
        </div>
        <Section id="shops" title="المحلات">
          <div className="grid gap-4 md:grid-cols-2">
            {shops.map(shop => <ShopCard key={shop.id} shop={shop} data={data} canWrite={canWrite}/>)}
          </div>
          {!shops.length && <Empty>لا توجد محلات مسجلة لهذا العرض.</Empty>}
        </Section>
        <Section id="workers" title="العمال وتجديد تصاريح العمل">
          {canWrite && <div className="mb-4"><WorkerForm shops={shops}/></div>}
          {workers.length ? <Table headers={["المحل","العامل","الراتب المرجعي","تاريخ تجديد التصريح","الحالة",...(canWrite?["الإجراء"]:[])]}>
            {workers.map(w => <tr key={w.id}>
              <Cell>{shopName(w.shop_id)}</Cell><Cell><span dir="auto">{w.full_name}</span></Cell>
              <Cell><Bhd value={w.standard_salary}/></Cell><Cell><span dir="ltr">{dateText(w.permit_renewal_date)}</span></Cell>
              <Cell>{w.active ? "نشط" : "غير نشط"}</Cell>
              {canWrite && <Cell><WorkerForm shops={shops} worker={w}/></Cell>}
            </tr>)}
          </Table> : <Empty>لا يوجد عمال مسجلون بعد.</Empty>}
        </Section>
        <Section id="obligations" title="المستحقات الشهرية">
          {previousPreviewFailed && <p role="status" className="mb-3 text-sm text-amber-800">تعذر تحميل مستحقات الشهر السابق للنسخ. حدّث الصفحة وأعد المحاولة.</p>}
          {shops.map(shop => {
            const period = data.periods.find(p => p.shop_id === shop.id);
            const rows = data.obligations.filter(o => o.shop_id === shop.id);
            const previousPreview = previousPreviews.find(p=>p.id===shop.id);
            return <div key={shop.id} className="mb-5 last:mb-0">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-blue-900">{shop.name}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  {canWrite && previousMonth && previousPreview &&
                    <BusinessMonthCopyDialog key={shop.id+":"+month} source={previousMonth} target={month}
                      previews={[previousPreview]} shopFilter={shopFilter} fromPrevious/>}
                  {canWrite && !period && shop.active && <OpenMonth shop={shop} month={month}/>}
                  {canWrite && period?.status==="open" && <ObligationForm shop={shop} period={period} categories={data.categories} workers={data.workers}/>}
                </div>
              </div>
              {!period ? <Empty>لم يُنشأ شهر لهذا المحل بعد.</Empty> : rows.length ? <Table headers={["التصنيف","البند","العدد","مبلغ الوحدة","التعديل","المستحق","المدفوع","المتبقي","الاستحقاق",...(canWrite?["الإجراءات"]:[])]}>
                {rows.map(o => <tr key={o.id}>
                  <Cell>{o.category_name}</Cell><Cell>{o.label}{o.worker_name && <span className="mt-1 block text-xs text-slate-500" dir="auto">{o.worker_name}</span>}</Cell>
                  <Cell>{o.quantity}</Cell><Cell><Bhd value={o.unit_amount}/></Cell><Cell><Bhd value={o.adjustment_amount}/></Cell>
                  <Cell><strong><Bhd value={o.amount}/></strong></Cell><Cell><Bhd value={o.paid_amount}/></Cell>
                  <Cell><span className="font-semibold text-amber-800"><Bhd value={o.remaining_amount}/></span></Cell><Cell><span dir="ltr">{dateText(o.due_on)}</span></Cell>
                  {canWrite && <Cell>{period.status==="open" ? <div className="flex flex-wrap gap-1.5">
                    <ObligationForm shop={shop} period={period} categories={data.categories} workers={data.workers} obligation={o}/>
                    {Number(o.remaining_amount)>0 && <PaymentForm shop={shop} obligation={o} today={data.today}/>}
                    {!o.payment_history && <DeleteObligation obligation={o}/>}
                  </div> : "—"}</Cell>}
                </tr>)}
              </Table> : <Empty>لا توجد بنود مستحقة لهذا الشهر.</Empty>}
            </div>;
          })}
        </Section>
        <Section id="funding" title="المبالغ المستلمة لتغطية المستحقات">
          {canWrite && <div className="mb-4 flex flex-wrap gap-2">{shops.map(shop=>{
            const period=data.periods.find(p=>p.shop_id===shop.id && p.status==="open");
            return period ? <FundingForm key={shop.id} shop={shop} period={period} today={data.today}/> : null;
          })}</div>}
          {receipts.length ? <Table headers={["المحل","تاريخ الاستلام","المبلغ","المرجع","الملاحظات","الحالة",...(canWrite?["الإجراء"]:[])]}>
            {receipts.map(r => <tr key={r.id} className={r.voided_at ? "text-slate-500" : ""}>
              <Cell>{periodShopName(r.period_id)}</Cell><Cell><span dir="ltr">{dateText(r.received_on)}</span></Cell>
              <Cell><Bhd value={r.amount}/></Cell><Cell>{r.reference_no ?? "—"}</Cell><Cell>{r.notes ?? "—"}</Cell>
              <Cell>{r.voided_at ? <>ملغى<span className="mt-1 block text-xs">{r.void_reason}</span></> : "مسجل"}</Cell>
              {canWrite && <Cell>{!r.voided_at && openPeriod(r.period_id) ? <CancelEntry kind="funding" id={r.id} context={periodShopName(r.period_id)+" — "+money(r.amount)+" د.ب"}/> : "—"}</Cell>}
            </tr>)}
          </Table> : <Empty>لا توجد مقبوضات مسجلة لهذا الشهر.</Empty>}
        </Section>
        <Section id="payments" title="سداد الفواتير والرواتب والإيجار">
          {canWrite && <p className="mb-4 text-sm text-slate-600">لتسجيل سداد، اضغط زر «سداد» بجانب البند في <a href="#obligations" className="font-semibold text-blue-700 underline">المستحقات الشهرية</a>.</p>}
          {payments.length ? <Table headers={["المحل","البند","تاريخ السداد","المبلغ المدفوع","المرجع","الحالة",...(canWrite?["الإجراء"]:[])]}>
            {payments.map(p => <tr key={p.id} className={p.voided_at ? "text-slate-500" : ""}>
              <Cell>{shopName(p.shop_id)}</Cell><Cell>{p.obligation_label}</Cell><Cell><span dir="ltr">{dateText(p.paid_on)}</span></Cell>
              <Cell><Bhd value={p.amount}/></Cell><Cell>{p.reference_no ?? "—"}</Cell><Cell>{p.voided_at ? <>ملغى<span className="mt-1 block text-xs">{p.void_reason}</span></> : "مسجل"}</Cell>
              {canWrite && <Cell>{!p.voided_at && openPeriod(p.period_id) ? <CancelEntry kind="payment" id={p.id} context={shopName(p.shop_id)+" — "+p.obligation_label+" — "+money(p.amount)+" د.ب"}/> : "—"}</Cell>}
            </tr>)}
          </Table> : <Empty>لا توجد مدفوعات مسجلة لهذا الشهر.</Empty>}
        </Section>
      </div>
    </main>
  );
}
