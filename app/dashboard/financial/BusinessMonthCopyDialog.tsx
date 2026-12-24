"use client";

import {useId,useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {createReviewedNextMonth,type ActionResult} from "./actions";
import {calculation,filsText,validDueDate,type CopyRequest,type PreviewShop,type PreviewRow} from "../../../lib/business-month-copy";

type DraftShop=PreviewShop & {chosen:boolean};
type FieldKey="quantity"|"unit_amount"|"adjustment_amount"|"due_on";

function copyPreview(previews:PreviewShop[]):DraftShop[] {
  return previews.map(shop=>({...shop,chosen:true,rows:shop.rows.map(row=>({...row}))}));
}

function lineTotal(rows:PreviewRow[]):bigint|null {
  let total=BigInt(0);
  for(const row of rows.filter(r=>r.include)) {
    const v=calculation(row);
    if(v===null)return null;
    total+=v;
  }
  return total;
}

const cls="w-full min-w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm focus:outline-2 focus:outline-blue-600 disabled:bg-slate-100 disabled:text-slate-400";

export default function BusinessMonthCopyDialog({source,target,previews,shopFilter,fromPrevious=false}:{
  source:string;target:string;previews:PreviewShop[];shopFilter:string;fromPrevious?:boolean;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const router=useRouter();
  const heading=useId();
  const busy=useRef(false);
  const requestId=useRef("");
  const saved=useRef<CopyRequest|null>(null);
  const [draft,setDraft]=useState<DraftShop[]>(()=>copyPreview(previews));
  const [confirmed,setConfirmed]=useState(false);
  const [pending,setPending]=useState(false);
  const [result,setResult]=useState<(ActionResult&{month?:string})|null>(null);
  const selected=draft.filter(s=>s.chosen);
  const count=selected.reduce((n,s)=>n+s.rows.filter(r=>r.include).length,0);
  const valid=selected.length>0&&selected.every(s=>s.rows.some(r=>r.include)&&lineTotal(s.rows)!==null&&
    s.rows.filter(r=>r.include).every(r=>validDueDate(r.due_on,target)));
  const total=valid?selected.reduce((n,s)=>n+(lineTotal(s.rows)??BigInt(0)),BigInt(0)):null;
  const locked=pending||result?.status==="uncertain"||result?.status==="success";
  const targetUrl="/dashboard/financial?month="+encodeURIComponent(target)+"&shop="+encodeURIComponent(shopFilter);
  const [year,month]=target.split("-").map(Number);
  const lastDay=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);

  function open(){
    if(busy.current)return;
    requestId.current=crypto.randomUUID();
    saved.current=null;
    setDraft(copyPreview(previews));setConfirmed(false);setResult(null);
    dialog.current?.showModal();
  }
  function close(){
    if(!busy.current&&result?.status!=="uncertain")dialog.current?.close();
  }
  function choose(shopId:string,chosen:boolean){
    setDraft(old=>old.map(s=>s.id===shopId?{...s,chosen}:s));
    setConfirmed(false);
  }
  function edit(shopId:string,rowId:string,patch:Partial<Pick<PreviewRow,FieldKey|"include">>){
    setDraft(old=>old.map(s=>s.id!==shopId?s:{...s,rows:s.rows.map(r=>r.id!==rowId?r:{...r,...patch})}));
    setConfirmed(false);
  }

  async function send(payload:CopyRequest){
    if(busy.current)return;
    busy.current=true;setPending(true);setResult(null);saved.current=payload;
    try{
      const outcome=await createReviewedNextMonth(requestId.current,payload);
      setResult(outcome);
      if(outcome.status==="success"&&outcome.month===target){
        dialog.current?.close();
        if(fromPrevious) router.refresh();
        else router.push(targetUrl);
      }
    } catch {
      setResult({status:"uncertain",message:"تعذر التأكد من حفظ المستحقات. اعرض الشهر المستهدف للتحقق قبل أي محاولة أخرى."});
    } finally{busy.current=false;setPending(false);}
  }

  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(locked||!valid||!confirmed)return;
    const payload:CopyRequest={source,confirm:true,shops:selected.map(shop=>({
      shop_id:shop.id,rows:shop.rows.map(({id,revision,include,quantity,unit_amount,adjustment_amount,due_on})=>(
        {id,revision,include,quantity,unit_amount,adjustment_amount,due_on}
      )),
    }))};
    void send(payload);
  }

  return <>
    <button type="button" onClick={open} className="rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800" data-management-button-tone="success">
      {fromPrevious?"نسخ مستحقات الشهر السابق":"إنشاء مستحقات الشهر التالي"}
    </button>
    <dialog ref={dialog} aria-labelledby={heading} dir="rtl"
      onCancel={e=>{if(busy.current||result?.status==="uncertain")e.preventDefault();}}
      className="fixed inset-0 m-auto max-h-[93dvh] w-[min(97vw,75rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white p-4 sm:px-6">
        <div><h2 id={heading} className="text-xl font-bold">{fromPrevious?"مراجعة مستحقات الشهر السابق":"مراجعة مستحقات الشهر التالي"}</h2>
          <p className="mt-1 text-sm text-slate-500"><span dir="ltr">{source}</span> إلى <span dir="ltr">{target}</span></p>
        </div>
        <button type="button" onClick={close} disabled={pending||result?.status==="uncertain"} className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40" data-management-button-tone="neutral">إغلاق</button>
      </div>
      <form onSubmit={submit} className="space-y-4 p-4 sm:p-6">
        <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-950">القيم المقترحة من الشهر السابق. راجع الفواتير والرواتب وعدّلها، واستبعد البنود غير المتكررة. تواريخ الاستحقاق والملاحظات لا تُنسخ، ولا يُنسخ أي استلام أو سداد.</p>
        <fieldset disabled={locked} className="space-y-4 disabled:opacity-75">
          {draft.map(shop=>{
            const sum=lineTotal(shop.rows);
            return <section key={shop.id} className="rounded-xl border border-slate-200 p-3 sm:p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-lg font-bold">
                  <input type="checkbox" className="size-4" checked={shop.chosen} onChange={e=>choose(shop.id,e.target.checked)}/>{shop.name}
                </label>
                <span className="text-sm text-slate-600">الإجمالي المقترح: <strong className="text-slate-900" dir="ltr">{sum===null?"—":filsText(sum)} د.ب</strong></span>
              </div>
              {shop.chosen&&<div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[800px] text-right text-sm">
                  <thead className="bg-slate-100 text-slate-700"><tr>
                    {["نسخ","البند","العدد","مبلغ الوحدة (د.ب)","التعديل (د.ب)","الإجمالي (د.ب)","الاستحقاق"].map(label=><th key={label} scope="col" className="px-2 py-3 font-semibold">{label}</th>)}
                  </tr></thead>
                  <tbody className="divide-y divide-slate-200">
                    {shop.rows.map(row=>{
                      const amount=calculation(row),disabled=!row.include||!row.eligible;
                      return <tr key={row.id} className={disabled?"bg-slate-50 text-slate-500":""}>
                        <td className="px-2 py-2"><input type="checkbox" checked={row.include} disabled={!row.eligible} aria-label={"نسخ "+row.label} onChange={e=>edit(shop.id,row.id,{include:e.target.checked})}/></td>
                        <td className="min-w-44 px-2 py-2">
                          <p className="font-semibold">{row.label}</p>
                          <p className="text-xs text-slate-500">{row.category_name}{row.worker_name&&!row.label.includes(row.worker_name)?" · "+row.worker_name:""}</p>
                          {!row.eligible&&<p className="text-xs text-amber-700">غير نشط — مستبعد</p>}
                        </td>
                        <td className="w-24 px-2 py-2"><input className={cls} type="number" dir="ltr" min="1" max="10000" step="1" required={!disabled} disabled={disabled} aria-label={"عدد "+row.label} value={row.quantity} onChange={e=>edit(shop.id,row.id,{quantity:e.target.value})}/></td>
                        <td className="w-32 px-2 py-2"><input className={cls} type="text" dir="ltr" inputMode="decimal" maxLength={13} required={!disabled} disabled={disabled} aria-label={"مبلغ "+row.label} value={row.unit_amount} onChange={e=>edit(shop.id,row.id,{unit_amount:e.target.value})}/></td>
                        <td className="w-32 px-2 py-2"><input className={cls} type="text" dir="ltr" inputMode="decimal" maxLength={14} required={!disabled} disabled={disabled} aria-label={"تعديل "+row.label} value={row.adjustment_amount} onChange={e=>edit(shop.id,row.id,{adjustment_amount:e.target.value})}/></td>
                        <td className="whitespace-nowrap px-2 py-2 font-semibold" dir="ltr">{disabled?"—":amount===null?<span className="text-red-700">غير صالح</span>:filsText(amount)}</td>
                        <td className="w-40 px-2 py-2"><input className={cls} type="date" dir="ltr" min={target+"-01"} max={lastDay} disabled={disabled} aria-label={"استحقاق "+row.label} value={row.due_on} onChange={e=>edit(shop.id,row.id,{due_on:e.target.value})}/></td>
                      </tr>;
                    })}
                  </tbody>
                </table>
              </div>}
            </section>;
          })}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-100 p-4">
            <p>عدد البنود المختارة: <strong>{count}</strong></p>
            <p>إجمالي المستحقات الجديدة: <strong dir="ltr">{total===null?"—":filsText(total)} د.ب</strong></p>
          </div>
          {!valid&&<p className="text-sm text-red-700" role="status">اختر محلًا وبندًا واحدًا على الأقل لكل محل، وتأكد من صحة المبالغ والتواريخ.</p>}
          <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
            <input type="checkbox" className="mt-1 size-4 shrink-0" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
            راجعت البنود والمبالغ وأعتمد حفظ المستحقات للشهر المحدد. لا يمثل هذا الاستلام أو السداد الفعلي.
          </label>
        </fieldset>
        {result&&<p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">{result.message}</p>}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
          {result?.status==="uncertain"?<>
            <button type="button" className="rounded-lg bg-blue-700 px-4 py-3 text-white" onClick={()=>window.location.assign(targetUrl)}>عرض الشهر المستهدف للتحقق</button>
            <button type="button" className="rounded-lg border border-slate-300 px-4 py-3" onClick={()=>saved.current&&void send(saved.current)}>إعادة نفس الطلب</button>
          </>:result?.status==="success"?<button type="button" className="rounded-lg bg-green-700 px-4 py-3 text-white" onClick={()=>fromPrevious?router.refresh():router.push(targetUrl)}>عرض المستحقات</button>:<>
            <button type="submit" disabled={pending||!valid||!confirmed} className="rounded-lg bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-50" data-management-button-tone="success">{pending?"جارٍ حفظ المستحقات...":fromPrevious?"اعتماد وحفظ المستحقات":"اعتماد وإنشاء الشهر"}</button>
            <button type="button" disabled={pending} onClick={close} className="rounded-lg bg-slate-100 px-4 py-3 disabled:opacity-50" data-management-button-tone="neutral">إلغاء</button>
          </>}
        </div>
      </form>
    </dialog>
  </>;
}
