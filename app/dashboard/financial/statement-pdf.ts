// Browser-only PDF renderer. The very same A4 document is used for printing and sharing.
// Native canvas lays out Arabic and English with the browser's font shaping.
// No financial data is sent to a rendering service.
import { reportMoney, type ShopStatement } from "../../../lib/business-shop-report";

const W = 595, H = 842, M = 34, WIDTH = W - M * 2, BOTTOM = H - 52;
const SCALE = 3;
const FONT = 'Arial, "Segoe UI", "Noto Sans Arabic", sans-serif';
const INK = "#172033", MUTED = "#475569", BORDER = "#b9c2ce", PALE = "#f1f5f9";
type Line = { text: string; direction: CanvasDirection; size: number; bold?: boolean; color?: string };
type ImagePage = { bytes: Uint8Array; width: number; height: number };
type Cell = { lines: Line[]; align?: CanvasTextAlign };

const line = (text: string, direction: CanvasDirection, size = 10, bold = false, color = INK): Line =>
  ({ text, direction, size, bold, color });
function dual(ar: string, en: string, size = 10, bold = false): Line[] {
  return ar === en
    ? [line(ar, /[\u0600-\u08ff]/.test(ar) ? "rtl" : "ltr", size, bold)]
    : [line(ar, "rtl", size, bold), line(en, "ltr", Math.max(8, size - 1), false, MUTED)];
}
const money = (value: string) => reportMoney(value);
const amount = (value: string, bold = false): Cell => ({ lines: [line(money(value), "ltr", 10, bold)], align: "center" });

function setFont(ctx: CanvasRenderingContext2D, l: Line) {
  ctx.font = `${l.bold ? "bold" : "normal"} ${l.size}px ${FONT}`;
  ctx.direction = l.direction;
}
function wrap(ctx: CanvasRenderingContext2D, l: Line, maxWidth: number): Line[] {
  setFont(ctx, l);
  if (ctx.measureText(l.text).width <= maxWidth) return [l];
  const result: Line[] = [];
  let current = "";
  const push = () => { if (current) result.push({ ...l, text: current }); current = ""; };
  for (const word of l.text.split(/\s+/)) {
    const combined = current ? current + " " + word : word;
    if (ctx.measureText(combined).width <= maxWidth) { current = combined; continue; }
    push();
    if (ctx.measureText(word).width <= maxWidth) { current = word; continue; }
    // Long custom labels must never extend outside the cell.
    for (const ch of Array.from(word)) {
      if (current && ctx.measureText(current + ch).width > maxWidth) push();
      current += ch;
    }
  }
  push();
  return result.length ? result : [l];
}
function fitNumber(ctx: CanvasRenderingContext2D, l: Line, maxWidth: number): Line {
  setFont(ctx, l);
  const measured = ctx.measureText(l.text).width;
  return measured > maxWidth ? { ...l, size: Math.max(5, l.size * maxWidth / measured) } : l;
}
function leading(l: Line) { return l.size * 1.35; }
function drawLines(ctx: CanvasRenderingContext2D, lines: Line[], x: number, y: number, width: number,
  align: CanvasTextAlign = "right") {
  for (const l of lines) {
    setFont(ctx, l);
    ctx.textBaseline = "middle";
    ctx.textAlign = align;
    ctx.fillStyle = l.color ?? INK;
    const anchor = align === "center" ? x + width / 2 : align === "left" ? x : x + width;
    ctx.fillText(l.text, anchor, y + leading(l) / 2, width);
    y += leading(l);
  }
}
const heightOf = (lines: Line[]) => lines.reduce((sum, l) => sum + leading(l), 0);

function packPdf(pages: ImagePage[]): ArrayBuffer {
  if (!pages.length) throw new Error("Empty PDF");
  const enc = new TextEncoder(), chunks: Uint8Array[] = [], offsets: number[] = [0];
  let length = 0;
  const add = (v: string | Uint8Array) => {
    const bytes = typeof v === "string" ? enc.encode(v) : v;
    chunks.push(bytes); length += bytes.byteLength;
  };
  const start = (id: number) => { offsets[id] = length; add(id + " 0 obj\n"); };
  const end = () => add("\nendobj\n");
  add("%PDF-1.4\n"); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
  start(1); add("<< /Type /Catalog /Pages 2 0 R >>"); end();
  start(2); add("<< /Type /Pages /Count " + pages.length + " /Kids [" +
    pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ") + "] >>"); end();
  for (const [i, page] of pages.entries()) {
    const id = 3 + i * 3, image = id + 1, content = id + 2;
    start(id);
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`);
    end();
    start(image);
    add(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`);
    add(page.bytes); add("\nendstream"); end();
    const drawing = `q\n${W} 0 0 ${H} 0 0 cm\n/Im0 Do\nQ\n`;
    start(content); add(`<< /Length ${enc.encode(drawing).length} >>\nstream\n`); add(drawing); add("endstream"); end();
  }
  const xref = length, count = 3 + pages.length * 3;
  add(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i++) add(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const buffer = new ArrayBuffer(length), bytes = new Uint8Array(buffer);
  let pos = 0; for (const chunk of chunks) { bytes.set(chunk, pos); pos += chunk.length; }
  return buffer;
}

export async function createStatementPdf(report: ShopStatement): Promise<File> {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  canvas.width = W * SCALE; canvas.height = H * SCALE;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("PDF canvas unavailable");
  const ctx = context;
  const pages: ImagePage[] = [];
  let y = M, number = 0;
  const drawBox = (x: number, top: number, width: number, height: number, fill?: string) => {
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, top, width, height); }
    ctx.strokeStyle = BORDER; ctx.lineWidth = 0.65; ctx.strokeRect(x, top, width, height);
  };
  function header() {
    const title = dual("كشف المدفوع والمتبقي — " + report.shopName, "Payment Statement — " + report.shopNameEn,
      number === 1 ? 16 : 12, true).flatMap(l => wrap(ctx, l, WIDTH));
    drawLines(ctx, title, M, y, WIDTH);
    y += heightOf(title) + 7;
    const metadata = [
      line("الشهر / Month: " + report.month, "rtl", 9),
      line("حتى تاريخ / As of: " + report.asOf, "rtl", 9),
      line(report.periodStatus === "open" ? "شهر مفتوح / Open" : "شهر مغلق / Closed", "rtl", 9),
    ];
    metadata.forEach((l,i) => drawLines(ctx, [l], M + (2-i) * WIDTH / 3, y, WIDTH / 3 - 2, "center"));
    y += 21;
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(M, y); ctx.lineTo(W-M,y); ctx.stroke();
    y += 13;
  }
  function newPage() {
    if (number >= 200) throw new Error("Report too large for this device");
    number++;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0); ctx.fillStyle = "#ffffff"; ctx.fillRect(0,0,W,H);
    y = M; header();
  }
  async function finishPage() {
    ctx.strokeStyle = BORDER; ctx.lineWidth = 0.65;
    ctx.beginPath(); ctx.moveTo(M,H-42); ctx.lineTo(W-M,H-42); ctx.stroke();
    drawLines(ctx, [line("صفحة / Page " + number, "rtl", 9, false, MUTED)], M,H-36, WIDTH,"center");
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,"image/jpeg",0.94));
    if (!blob || blob.type !== "image/jpeg") throw new Error("PDF image generation failed");
    pages.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
  }
  async function ensure(height: number) {
    if (y + height <= BOTTOM) return false;
    await finishPage(); newPage();
    if (y + height > BOTTOM) throw new Error("PDF content too tall");
    return true;
  }
  function sectionHeading(ar: string, en: string) {
    const lines = dual(ar,en,12,true).flatMap(l => wrap(ctx,l,WIDTH));
    drawLines(ctx,lines,M,y,WIDTH);
    y += heightOf(lines)+5;
  }
  function summaryCards() {
    const cards = [
      ["إجمالي المستحق","Total due",report.due],
      ["إجمالي المدفوع فعليًا","Total paid",report.paid],
      ["إجمالي المتبقي للسداد","Total outstanding",report.remaining],
    ];
    const cw=(WIDTH-16)/3;
    cards.forEach(([ar,en,value],i) => {
      const x=M+(2-i)*(cw+8);
      drawBox(x,y,cw,67,PALE);
      const labels=dual(ar,en,10,true).flatMap(l=>wrap(ctx,l,cw-12));
      drawLines(ctx,labels,x+6,y+5,cw-12,"center");
      drawLines(ctx,[fitNumber(ctx,line(money(value)+" BHD","ltr",14,true),cw-12)],x+6,y+42,cw-12,"center");
    });
    y+=80;
  }
  type Table = { widths: number[]; headings: Cell[]; ar: string; en: string };
  const ob: Table={ widths:[WIDTH-250,82,82,86], headings:[
    {lines:dual("البند","Item",10,true)},{lines:dual("المستحق","Due",10,true),align:"center"},
    {lines:dual("المدفوع","Paid",10,true),align:"center"},{lines:dual("المتبقي","Outstanding",10,true),align:"center"}
  ],ar:"تفصيل المستحقات (د.ب)",en:"Obligation details (BHD)" };
  const pay: Table={ widths:[WIDTH-184,100,84], headings:[
    {lines:dual("البند","Item",10,true)},{lines:dual("تاريخ السداد","Payment date",10,true),align:"center"},
    {lines:dual("المبلغ","Amount",10,true),align:"center"}
  ],ar:"الدفعات المسجلة فعليًا (د.ب)",en:"Recorded payments (BHD)"};
  function layout(table: Table, cells: Cell[]) {
    if(cells.length!==table.widths.length) throw new Error("PDF column mismatch");
    const wrapped=cells.map((c,i)=>({ ...c, lines:c.lines.flatMap(l=>c.align==="center" && /^[0-9,.]+$/.test(l.text)
      ? [fitNumber(ctx,l,table.widths[i]-12)] : wrap(ctx,l,table.widths[i]-12)) }));
    return {cells:wrapped, height:Math.max(29,...wrapped.map(c=>heightOf(c.lines)+10))};
  }
  function paintRow(table: Table, prepared: ReturnType<typeof layout>, fill?: string) {
    let x=W-M;
    for (const [i,c] of prepared.cells.entries()) {
      const width=table.widths[i]; x-=width;
      drawBox(x,y,width,prepared.height,fill);
      drawLines(ctx,c.lines,x+6,y+5,width-12,c.align??"right");
    }
    y+=prepared.height;
  }
  function tableStart(table: Table) {
    sectionHeading(table.ar,table.en); paintRow(table,layout(table,table.headings),PALE);
  }
  async function tableRow(table: Table,cells: Cell[],fill?: string) {
    const row=layout(table,cells);
    if(y+row.height>BOTTOM) {
      await finishPage(); newPage(); tableStart(table);
      if(y+row.height>BOTTOM) throw new Error("PDF row too tall");
    }
    paintRow(table,row,fill);
  }
  try {
    newPage(); summaryCards(); tableStart(ob);
    for(const row of report.rows) {
      const labels=[...dual(row.label,row.labelEn,10,true),
        ...dual(row.category,row.categoryEn,8).map(l=>({...l,color:MUTED}))];
      await tableRow(ob,[{lines:labels},amount(row.due),amount(row.paid),amount(row.remaining)]);
    }
    if (!report.rows.length) {
      await ensure(36);
      drawLines(ctx,dual("لا توجد مستحقات مسجلة.","No obligations recorded."),M,y+4,WIDTH);
      y+=36;
    }
    await tableRow(ob,[{lines:dual("الإجمالي","Total",10,true)},amount(report.due,true),amount(report.paid,true),amount(report.remaining,true)],PALE);
    y+=17;
    await ensure(128); tableStart(pay);
    if (report.payments.length) {
      for(const payment of report.payments) {
        await tableRow(pay,[{lines:dual(payment.label,payment.labelEn)}, {lines:[line(payment.date,"ltr",10)],align:"center"},amount(payment.amount)]);
      }
    } else {
      drawLines(ctx,dual("لا توجد دفعات مسجلة لهذا الشهر.","No payments recorded for this month."),M,y+5,WIDTH);
      y+=35;
    }
    await finishPage();
    const shop = report.shopCode === "bakery" ? "Bakery" : report.shopCode === "coldstore" ? "Cold-Store" : "Shop";
    const month=/^\d{4}-\d{2}$/.test(report.month)?report.month:"statement";
    return new File([packPdf(pages)],`${shop}-${month}.pdf`,{type:"application/pdf"});
  } finally { canvas.width=1; canvas.height=1; }
}
