import BusinessActionDialog, { type DialogField } from "./BusinessActionDialog";
import type { Shop, Worker, Category, Period, Obligation } from "../../../lib/business-financial";

const notes: DialogField = {name:"notes", label:"ملاحظات (اختياري)", type:"textarea", maxLength:1000};
const reference: DialogField = {name:"reference_no", label:"الرقم المرجعي (اختياري)", maxLength:120};
const reason: DialogField = {name:"reason",label:"سبب الإلغاء",type:"textarea",required:true,minLength:3,maxLength:500};

export function EditShop({ shop }: {shop:Shop}) {
  return <BusinessActionDialog title="تعديل بيانات المحل" button="تعديل المحل" operation="update_shop"
    fixed={{id:shop.id,revision:String(shop.revision)}}
    fields={[
      {name:"name",label:"اسم المحل",value:shop.name,required:true,maxLength:120},
      {name:"electricity_account_no",label:"رقم حساب الكهرباء",value:shop.electricity_account_no??"",maxLength:40},
      {name:"insurance_registration_no",label:"رقم تسجيل التأمينات",value:shop.insurance_registration_no??"",maxLength:40},
      {name:"insurance_account_no",label:"حساب التأمينات",value:shop.insurance_account_no??"",maxLength:40},
    ]}/>;
}

export function WorkerForm({ shops, worker }: {shops:Shop[];worker?:Worker}) {
  const available = shops.filter(s=>s.active);
  if (worker && !available.some(s=>s.id===worker.shop_id)) return null;
  if (!available.length) return null;
  const fixed: Record<string,string> = worker ? {id:worker.id,shop_id:worker.shop_id,revision:String(worker.revision)} : {};
  const fields: DialogField[] = worker ? [] : [{
    name:"shop_id", label:"المحل", type:"select", required:true,
    value:available.length===1 ? available[0].id : "",
    options:[{value:"",label:"اختر المحل"},...available.map(s=>({value:s.id,label:s.name}))],
  }];
  fields.push(
    {name:"full_name",label:"اسم العامل",value:worker?.full_name??"",required:true,maxLength:160},
    {name:"permit_renewal_date",label:"تاريخ تجديد تصريح العمل",type:"date",value:worker?.permit_renewal_date??""},
    {name:"standard_salary",label:"الراتب المرجعي (د.ب، اختياري)",type:"money",value:worker?.standard_salary??"",hint:"للرجوع إليه فقط؛ المستحق الشهري يُسجل بشكل منفصل."},
    {name:"active",label:"الحالة",type:"select",required:true,value:worker && !worker.active ? "false":"true",
      options:[{value:"true",label:"نشط"},{value:"false",label:"غير نشط"}]},
  );
  return <BusinessActionDialog operation="save_worker" title={worker?"تعديل بيانات العامل":"إضافة عامل"} button={worker?"تعديل":"إضافة عامل"}
    fixed={fixed} fields={fields}/>;
}

export function OpenMonth({shop,month}:{shop:Shop;month:string}) {
  return <BusinessActionDialog title="إنشاء شهر للمحل" button="إنشاء الشهر" operation="open_month"
    fixed={{shop_id:shop.id,month_start:month+"-01"}}
    context={shop.name+" — "+month+"\nإنشاء شهر مفتوح لتسجيل المستحقات، دون تسجيل أي قبض أو سداد."} submitLabel="إنشاء"/>;
}

export function ObligationForm({ shop, period, categories, workers, obligation }:
  {shop:Shop;period:Period;categories:Category[];workers:Worker[];obligation?:Obligation}) {
  const locked = obligation?.payment_history === true;
  const fixed: Record<string,string> = {period_id:period.id};
  if (obligation) {
    fixed.id = obligation.id;
    fixed.revision = String(obligation.revision);
    if(locked) {
      fixed.category_code=obligation.category_code;
      fixed.worker_id=obligation.worker_id??"";
    }
  }
  const fields: DialogField[] = [];
  if(!locked) {
    fields.push(
      {name:"category_code", label:"التصنيف", type:"select", required:true,value:obligation?.category_code??"",
        options:[{value:"",label:"اختر التصنيف"},...categories.filter(c=>c.active||c.code===obligation?.category_code).map(c=>({value:c.code,label:c.name}))]},
      {name:"worker_id",label:"العامل (مطلوب للراتب)",type:"select",value:obligation?.worker_id??"",
        options:[{value:"",label:"لا ينطبق"},...workers.filter(w=>w.shop_id===shop.id&&(w.active||w.id===obligation?.worker_id)).map(w=>({value:w.id,label:w.full_name}))]},
    );
  }
  fields.push(
    {name:"label",label:"اسم البند",required:true,maxLength:200,value:obligation?.label??""},
    {name:"quantity",label:"العدد",required:true,type:"number",min:"1",max:"10000",value:String(obligation?.quantity??1)},
    {name:"unit_amount",label:"مبلغ الوحدة (د.ب)",required:true,type:"money",value:obligation?.unit_amount??""},
    {name:"adjustment_amount",label:"تعديل المبلغ (د.ب)",required:true,type:"signed-money",value:obligation?.adjustment_amount??"0.000",
      hint:"الإجمالي = العدد × مبلغ الوحدة + التعديل. يمكن إدخال تعديل سالب عند وجود خصم."},
    {name:"due_on",label:"تاريخ الاستحقاق (اختياري)",type:"date",value:obligation?.due_on??""},
    {...notes,value:obligation?.notes??""},
  );
  return <BusinessActionDialog title={obligation?"تعديل مستحق":"إضافة مستحق شهري"} button={obligation?"تعديل":"إضافة مستحق"} operation="save_obligation"
    fixed={fixed} fields={fields}
    context={shop.name+" — "+period.month_start.slice(0,7)+(locked?"\nالتصنيف والعامل ثابتان لوجود سجل سداد.":"")}/>;
}

export function DeleteObligation({obligation}:{obligation:Obligation}) {
  return <BusinessActionDialog title="حذف المستحق" button="حذف" operation="delete_obligation" danger
    fixed={{id:obligation.id,revision:String(obligation.revision)}}
    context={obligation.label+" — "+obligation.amount+" د.ب"}
    fields={[{...reason,label:"سبب الحذف"}]} confirm="أؤكد حذف المستحق غير المسدد مع حفظ سجل التدقيق." submitLabel="تأكيد الحذف"/>;
}

export function FundingForm({shop,period,today}:{shop:Shop;period:Period;today:string}) {
  return <BusinessActionDialog title="تسجيل مبلغ مستلم" button={"استلام — "+shop.name} operation="record_funding"
    fixed={{period_id:period.id}} context={shop.name+" — "+period.month_start.slice(0,7)+"\nيُسجل المبلغ المستلم فعليًا لتغطية المستحقات، وليس سدادًا لأي فاتورة."}
    fields={[
      {name:"amount",label:"المبلغ المستلم (د.ب)",type:"money",required:true},
      {name:"received_on",label:"تاريخ الاستلام الفعلي",type:"date",required:true,max:today},
      reference, notes,
    ]} confirm="أؤكد أن المبلغ استُلم فعليًا." submitLabel="تسجيل الاستلام"/>;
}

export function PaymentForm({shop,obligation,today}:{shop:Shop;obligation:Obligation;today:string}) {
  return <BusinessActionDialog title="تسجيل سداد فعلي" button="سداد" operation="record_payment"
    fixed={{obligation_id:obligation.id}}
    context={shop.name+" — "+obligation.label+"\nالمتبقي للسداد: "+obligation.remaining_amount+" د.ب"}
    fields={[
      {name:"amount",label:"المبلغ المدفوع (د.ب)",type:"money",required:true,hint:"يمكن تسجيل سداد جزئي بحد أقصى المبلغ المتبقي."},
      {name:"paid_on",label:"تاريخ السداد الفعلي",type:"date",required:true,max:today},
      reference, notes,
    ]} confirm="أؤكد أن المبلغ دُفع فعليًا." submitLabel="تسجيل السداد"/>;
}

export function CancelEntry({kind,id,context}:{kind:"funding"|"payment";id:string;context:string}) {
  return <BusinessActionDialog title={kind==="funding"?"إلغاء تسجيل مبلغ مستلم":"إلغاء تسجيل سداد"} button="إلغاء التسجيل"
    operation={kind==="funding"?"cancel_funding":"cancel_payment"} fixed={{id}} context={context} fields={[reason]} danger
    confirm="أؤكد إلغاء التسجيل الخاطئ مع الاحتفاظ بسجل التدقيق. هذا الإجراء لا يعيد تحويل المال فعليًا." submitLabel="تأكيد الإلغاء"/>;
}
