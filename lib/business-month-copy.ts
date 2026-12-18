// Shared, pure validation and exact BHD calculations for the monthly preview.
export const monthPattern=/^[2-9][0-9]{3}-(0[1-9]|1[0-2])$/;
export const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const amountPattern=/^(0|[1-9][0-9]{0,8})(\.[0-9]{1,3})?$/;
const signedPattern=/^-?(0|[1-9][0-9]{0,8})(\.[0-9]{1,3})?$/;

export type CopyRow = {
  id:string; revision:number; include:boolean; quantity:string;
  unit_amount:string; adjustment_amount:string; due_on:string;
};
export type CopyShop = {shop_id:string; rows:CopyRow[]};
export type CopyRequest = {source:string; confirm:true; shops:CopyShop[]};
export type PreviewRow = CopyRow & {
  label:string; category_name:string; worker_name:string|null; eligible:boolean;
};
export type PreviewShop = {id:string; name:string; rows:PreviewRow[]};

export function followingMonth(month:string):string|null {
  if(!monthPattern.test(month)) return null;
  const [year,number]=month.split("-").map(Number);
  if(number===12) return year===9999?null:String(year+1)+"-01";
  return String(year)+"-"+String(number+1).padStart(2,"0");
}

export function moneyFils(value:string):bigint|null {
  if(!signedPattern.test(value)) return null;
  const [whole,fraction=""]=value.replace(/^-/, "").split(".");
  const n=BigInt(whole)*BigInt(1000)+BigInt(fraction.padEnd(3,"0"));
  return value.startsWith("-")?-n:n;
}

export function calculation(row:CopyRow):bigint|null {
  if(!/^[1-9][0-9]{0,4}$/.test(row.quantity) || Number(row.quantity)>10000 ||
     !amountPattern.test(row.unit_amount) || !signedPattern.test(row.adjustment_amount)) return null;
  const unit=moneyFils(row.unit_amount), adjustment=moneyFils(row.adjustment_amount);
  if(unit===null||adjustment===null) return null;
  const total=BigInt(row.quantity)*unit+adjustment;
  return total>=BigInt(0)?total:null;
}

export function filsText(n:bigint):string {
  const absolute=n<BigInt(0)?-n:n;
  return (n<BigInt(0)?"-":"")+(absolute/BigInt(1000)).toString()+"."+(absolute%BigInt(1000)).toString().padStart(3,"0");
}

export function validDueDate(date:string,month:string):boolean {
  if(date==="") return true;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(month+"-")) return false;
  const d=new Date(date+"T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10)===date;
}

function object(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value);
}

export function parseCopyRequest(value:unknown):CopyRequest|null {
  if(!object(value)||typeof value.source!=="string"||!followingMonth(value.source)||
     value.confirm!==true||!Array.isArray(value.shops)||value.shops.length<1||value.shops.length>20) return null;
  const shops:CopyShop[]=[];
  const shopIds=new Set<string>();
  const rowIds=new Set<string>();
  for(const shop of value.shops) {
    if(!object(shop)||typeof shop.shop_id!=="string"||!uuidPattern.test(shop.shop_id)||
       shopIds.has(shop.shop_id)||!Array.isArray(shop.rows)||!shop.rows.length||shop.rows.length>300) return null;
    shopIds.add(shop.shop_id);
    const rows:CopyRow[]=[];
    for(const row of shop.rows) {
      if(!object(row)||typeof row.id!=="string"||!uuidPattern.test(row.id)||rowIds.has(row.id)||
        typeof row.revision!=="number"||!Number.isSafeInteger(row.revision)||row.revision<1||
        typeof row.include!=="boolean"||typeof row.quantity!=="string"||row.quantity.length>5||
        typeof row.unit_amount!=="string"||row.unit_amount.length>14||
        typeof row.adjustment_amount!=="string"||row.adjustment_amount.length>14||
        typeof row.due_on!=="string"||row.due_on.length>10) return null;
      rowIds.add(row.id);
      const parsed:CopyRow={id:row.id,revision:row.revision,include:row.include,quantity:row.quantity,
        unit_amount:row.unit_amount,adjustment_amount:row.adjustment_amount,due_on:row.due_on};
      if(parsed.include&&(calculation(parsed)===null||!validDueDate(parsed.due_on,followingMonth(value.source)!))) return null;
      rows.push(parsed);
    }
    if(!rows.some(r=>r.include)||rowIds.size>500) return null;
    shops.push({shop_id:shop.shop_id,rows});
  }
  return {source:value.source,confirm:true,shops};
}
