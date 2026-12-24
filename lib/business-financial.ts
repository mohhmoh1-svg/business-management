import "server-only";
import { Pool } from "pg";
import { createHash } from "node:crypto";
import { followingMonth, calculation, filsText, parseCopyRequest, type CopyRequest, type PreviewShop } from "./business-month-copy";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readOAuthSession, SESSION_COOKIE } from "./oauth-session";

export type Shop = {
  id: string; code: string; name: string;
  electricity_account_no: string | null; insurance_registration_no: string | null;
  insurance_account_no: string | null; active: boolean; revision: number;
};
export type Worker = {
  id: string; shop_id: string; full_name: string; permit_renewal_date: string | null;
  standard_salary: string | null; active: boolean; revision: number;
};
export type Category = { code: string; name: string; sort_order: number; active: boolean };
export type Period = { id: string; shop_id: string; month_start: string; status: "open" | "closed" };
export type Obligation = {
  id: string; period_id: string; shop_id: string; category_code: string;
  worker_id: string | null; worker_name: string | null; category_name: string;
  label: string; quantity: number; unit_amount: string; adjustment_amount: string;
  amount: string; paid_amount: string; remaining_amount: string; due_on: string | null;
  revision: number; notes: string | null; payment_history: boolean;
};
export type FundingReceipt = {
  id: string; period_id: string; received_on: string; amount: string;
  reference_no: string | null; notes: string | null; voided_at: string | null;
  void_reason: string | null;
};
export type BillPayment = {
  id: string; obligation_id: string; obligation_label: string; period_id: string;
  shop_id: string; paid_on: string; amount: string; reference_no: string | null;
  notes: string | null; voided_at: string | null; void_reason: string | null;
};
export type Totals = {
  total_due: string; total_received: string; total_paid: string;
  remaining_to_receive: string; remaining_to_pay: string;
  funds_balance: string; excess_funding: string;
};
export type ShopSummary = Totals & {
  shop_id: string; shop_name: string; period_id: string | null; period_status: string | null;
};
export type BusinessWorkspace = {
  success: true; actor_id: string; month: string; today: string;
  currency_code: "BHD"; decimal_places: 3; write_enabled: boolean;
  shops: Shop[]; workers: Worker[]; categories: Category[]; periods: Period[];
  obligations: Obligation[]; funding_receipts: FundingReceipt[]; bill_payments: BillPayment[];
  summary: ShopSummary[]; grand_total: Totals & { shop_shortfalls: string };
};

type ManagerIdentity = { actorId: string; sessionId: string };
const PROJECT = "rimgosarvikcuxqsshjs";
let pool: Pool | undefined;

function getBusinessPool(): Pool {
  if (process.env.BUSINESS_DB_ENABLED?.trim() !== "true") {
    throw new Error("Business database disabled");
  }
  if (pool) return pool;
  const host = process.env.BUSINESS_DB_HOST?.trim() ?? "";
  const port = Number(process.env.BUSINESS_DB_PORT?.trim());
  const database = process.env.BUSINESS_DB_NAME?.trim();
  const user = process.env.BUSINESS_DB_USER?.trim();
  const password = process.env.BUSINESS_DB_PASSWORD;
  const pooled = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host);
  const direct = host === `db.${PROJECT}.supabase.co`;
  const expected = pooled ? `business_financial_backend.${PROJECT}` : "business_financial_backend";
  if ((!pooled && !direct) || ![5432, 6543].includes(port) ||
      database !== "postgres" || user !== expected || !password) {
    throw new Error("Business database configuration missing");
  }
  pool = new Pool({
    host, port, database, user, password,
    ssl: { rejectUnauthorized: true, ca: readFileSync(join(process.cwd(), "supabase-ca.crt"), "utf8") },
    max: 2, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000, statement_timeout: 15000,
  });
  pool.on("error", () => console.error("Business financial database connection error"));
  return pool;
}

export async function requireBusinessManager(): Promise<ManagerIdentity> {
  const session = await readOAuthSession();
  if (!session || session.access?.success !== true ||
      session.access?.general_manager !== true || session.access?.systems?.business !== true ||
      session.access?.user_id !== session.user?.id) {
    redirect("/login");
  }
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE)?.value ?? "";
  if (!/^[0-9a-f]{64}$/.test(sessionId) || !session.user?.id) redirect("/auth/session-expired");
  return { actorId: session.user.id, sessionId };
}

export function bahrainMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bahrain", year: "numeric", month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find(p => p.type === "year")?.value;
  const month = parts.find(p => p.type === "month")?.value;
  if (!year || !month) throw new Error("Month unavailable");
  return `${year}-${month}`;
}
export function validateMonth(value: unknown): string {
  return typeof value === "string" && /^[2-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(value)
    ? value : bahrainMonth();
}
export async function readBusinessWorkspace(identity: ManagerIdentity, month: string): Promise<BusinessWorkspace> {
  if (month !== validateMonth(month)) throw new Error("Invalid month");
  const response = await getBusinessPool().query<{ workspace: BusinessWorkspace }>(
    "SELECT business.get_workspace($1::text, $2::date) AS workspace",
    [identity.sessionId, month + "-01"]
  );
  return checkedBusinessWorkspace(response.rows[0]?.workspace, identity, month);
}

function checkedBusinessWorkspace(value: BusinessWorkspace | undefined, identity: ManagerIdentity, month: string): BusinessWorkspace {
  if (!value || value.success !== true || value.actor_id !== identity.actorId ||
      value.currency_code !== "BHD" || value.decimal_places !== 3 || value.month !== month + "-01" ||
      !Array.isArray(value.shops) || !Array.isArray(value.workers) || !Array.isArray(value.categories) ||
      !Array.isArray(value.periods) || !Array.isArray(value.obligations) ||
      !Array.isArray(value.funding_receipts) || !Array.isArray(value.bill_payments) ||
      !Array.isArray(value.summary) || !value.grand_total) {
    throw new Error("Business workspace response rejected");
  }
  return value;
}

export function businessWritesEnabled(): boolean {
  return process.env.BUSINESS_WRITE_ENABLED?.trim() === "true";
}

export async function performBusinessOperation(
  identity: ManagerIdentity, requestId: string, operation: string,
  payload: Record<string, string | boolean | null>
): Promise<void> {
  if (!businessWritesEnabled()) throw new Error("Business writing disabled");
  const response = await getBusinessPool().query<{ result: { success: boolean; request_id: string } }>(
    "SELECT business.perform_operation($1::text,$2::uuid,$3::text,$4::jsonb) AS result",
    [identity.sessionId, requestId, operation, JSON.stringify(payload)]
  );
  if (response.rows[0]?.result?.success !== true ||
      response.rows[0].result.request_id !== requestId) {
    throw new Error("Business operation response uncertain");
  }
}


export class MonthlyCopyBlocked extends Error {}

function eligibleRow(data:BusinessWorkspace, row:Obligation):boolean {
  return data.categories.some(c=>c.code===row.category_code&&c.active) &&
    (!row.worker_id || data.workers.some(w=>w.id===row.worker_id&&w.shop_id===row.shop_id&&w.active));
}

// A copy may populate a missing month or an existing, completely unused
// open month. Never overwrite obligations or copy into a month with financial history.
export function canPopulateBusinessMonth(target:BusinessWorkspace,shopId:string):boolean {
  if(target.write_enabled!==true || !target.shops.some(s=>s.id===shopId&&s.active)) return false;
  const periods=target.periods.filter(p=>p.shop_id===shopId);
  if(periods.length>1) return false;
  const period=periods[0];
  if(period && period.status!=="open") return false;
  if(target.obligations.some(o=>o.shop_id===shopId||o.period_id===period?.id)) return false;
  if(target.funding_receipts.some(r=>r.period_id===period?.id) ||
     target.bill_payments.some(p=>p.shop_id===shopId||p.period_id===period?.id)) return false;
  return true;
}

export function monthCopyPreview(source:BusinessWorkspace,target:BusinessWorkspace,visibleShopIds:string[]):PreviewShop[] {
  if(followingMonth(source.month.slice(0,7))!==target.month.slice(0,7) ||
     source.write_enabled!==true || target.write_enabled!==true) return [];
  return source.shops.filter(shop=>shop.active&&visibleShopIds.includes(shop.id)&&
    source.periods.some(p=>p.shop_id===shop.id)&&canPopulateBusinessMonth(target,shop.id))
    .map(shop=>({id:shop.id,name:shop.name,rows:source.obligations.filter(o=>o.shop_id===shop.id).map(o=>{
      const eligible=eligibleRow(source,o)&&eligibleRow(target,o);
      return {id:o.id,revision:o.revision,label:o.label,category_name:o.category_name,worker_name:o.worker_name,
        eligible,include:eligible,quantity:String(o.quantity),unit_amount:o.unit_amount,
        adjustment_amount:o.adjustment_amount,due_on:""};
    })})).filter(shop=>shop.rows.some(r=>r.eligible));
}

function childRequest(batchId:string,key:string):string {
  const h=createHash("sha256").update("business-month-copy-v1:"+batchId.toLowerCase()+":"+key).digest("hex");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-5"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);
}

export async function copyBusinessMonth(identity:ManagerIdentity,batchId:string,input:CopyRequest):Promise<string> {
  if(!businessWritesEnabled()) throw new MonthlyCopyBlocked("التسجيل غير مفعّل.");
  const request=parseCopyRequest(input);
  if(!request) throw new MonthlyCopyBlocked("بيانات المراجعة غير صالحة.");
  const target=followingMonth(request.source);
  if(!target) throw new MonthlyCopyBlocked("الشهر التالي غير صالح.");
  const client=await getBusinessPool().connect();
  let transaction=false, commitStarted=false, discard=false;
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    transaction=true;
    // Same transaction-wide lock used by the established financial service.
    await client.query("SELECT pg_catalog.pg_advisory_xact_lock(55471809,1)");
    async function workspace(month:string) {
      const response=await client.query<{workspace:BusinessWorkspace}>(
        "SELECT business.get_workspace($1::text,$2::date) AS workspace",[identity.sessionId,month+"-01"]);
      return checkedBusinessWorkspace(response.rows[0]?.workspace,identity,month);
    }
    const source=await workspace(request.source);
    const before=await workspace(target);
    if(!source.write_enabled||!before.write_enabled) throw new MonthlyCopyBlocked("التسجيل غير متاح حاليًا.");

    // Validate all selected shops and every source row (including unchecked rows)
    // before making any write. A changed list/revision requires a fresh preview.
    const plans=request.shops.map(selection=>{
      const shop=source.shops.find(s=>s.id===selection.shop_id&&s.active);
      const sourcePeriod=source.periods.find(p=>p.shop_id===selection.shop_id);
      if(!shop||!sourcePeriod) throw new MonthlyCopyBlocked("تغيرت بيانات المحل أو الشهر المصدر. حدّث الصفحة.");
      if(!canPopulateBusinessMonth(before,shop.id))
        throw new MonthlyCopyBlocked("الشهر المستهدف مغلق أو يحتوي على مستحقات أو عمليات مالية. لم تُستبدل بياناته.");
      const targetPeriod=before.periods.find(p=>p.shop_id===shop.id);
      const actual=source.obligations.filter(o=>o.shop_id===shop.id&&o.period_id===sourcePeriod.id);
      if(actual.length!==selection.rows.length) throw new MonthlyCopyBlocked("تغيرت قائمة المستحقات. حدّث الصفحة ثم راجعها مجددًا.");
      const rows=selection.rows.map(edit=>{
        const original=actual.find(o=>o.id===edit.id);
        if(!original||original.revision!==edit.revision)
          throw new MonthlyCopyBlocked("تغير أحد المستحقات بعد فتح النافذة. حدّث الصفحة.");
        if(edit.include&&(!eligibleRow(source,original)||!eligibleRow(before,original)))
          throw new MonthlyCopyBlocked("أحد العمال أو التصنيفات غير نشط حاليًا. حدّث الصفحة.");
        return {edit,original};
      }).filter(row=>row.edit.include);
      if(!rows.length) throw new MonthlyCopyBlocked("اختر بندًا واحدًا على الأقل لكل محل.");
      return {shop,rows,targetPeriod};
    });

    async function operation(key:string,name:string,payload:Record<string,string|boolean|null>) {
      const requestId=childRequest(batchId,key);
      const response=await client.query<{result:{success:boolean;request_id:string;entity_id:string;replayed:boolean}}>(
        "SELECT business.perform_operation($1::text,$2::uuid,$3::text,$4::jsonb) AS result",
        [identity.sessionId,requestId,name,JSON.stringify(payload)]
      );
      const result=response.rows[0]?.result;
      if(result?.success!==true||result.request_id!==requestId||result.replayed!==false||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result.entity_id))
        throw new Error("Unexpected monthly copy result");
      return result.entity_id;
    }
    const expected:{shopId:string;periodId:string;count:number;total:bigint;ids:Set<string>}[]=[];
    for(const plan of plans) {
      const periodId=plan.targetPeriod?.id ??
        await operation(plan.shop.id+":period","open_month",{shop_id:plan.shop.id,month_start:target+"-01"});
      let total=BigInt(0);
      const ids=new Set<string>();
      for(const {edit,original} of plan.rows) {
        const amount=calculation(edit);
        if(amount===null) throw new Error("Invalid reviewed amount");
        total+=amount;
        ids.add(await operation(original.id+":obligation","save_obligation",{
          period_id:periodId,category_code:original.category_code,worker_id:original.worker_id,
          label:original.label,quantity:edit.quantity,unit_amount:edit.unit_amount,
          adjustment_amount:edit.adjustment_amount,due_on:edit.due_on||null,notes:null,
        }));
      }
      expected.push({shopId:plan.shop.id,periodId,count:plan.rows.length,total,ids});
    }
    const final=await workspace(target);
    for(const check of expected) {
      const found=final.periods.find(p=>p.id===check.periodId&&p.shop_id===check.shopId&&p.status==="open");
      const rows=final.obligations.filter(o=>o.period_id===check.periodId);
      const stats=final.summary.find(s=>s.shop_id===check.shopId&&s.period_id===check.periodId);
      if(!found||rows.length!==check.count||rows.some(o=>!check.ids.has(o.id))||
        !stats||stats.total_due!==filsText(check.total)||
        Number(stats.total_received)!==0||Number(stats.total_paid)!==0||
        final.funding_receipts.some(r=>r.period_id===check.periodId)||
        final.bill_payments.some(p=>p.period_id===check.periodId)) {
        throw new Error("Monthly copy verification failed");
      }
    }
    commitStarted=true;
    const committed=await client.query("COMMIT");
    transaction=false;
    if(committed.command!=="COMMIT") throw new Error("Monthly copy commit not confirmed");
    return target;
  } catch(error) {
    let rolledBack=false;
    if(transaction) {
      try {await client.query("ROLLBACK");rolledBack=true;} catch {discard=true;}
    }
    if(error instanceof MonthlyCopyBlocked && !commitStarted) throw error;
    if(rolledBack&&!commitStarted) throw new MonthlyCopyBlocked("تعذر إنشاء الشهر. أُلغيت جميع الإضافات دون حفظ أي بند.");
    throw error;
  } finally {client.release(discard);}
}
