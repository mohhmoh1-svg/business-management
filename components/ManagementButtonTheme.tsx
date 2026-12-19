"use client";

import { useEffect } from "react";

const toneAttribute = "data-management-button-tone";
const candidates = 'button,input[type="button"],input[type="submit"],input[type="reset"],[role="button"],a[class]';

function normalizeLabel(raw: string): string {
  return raw.normalize("NFKC").toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/[^a-z0-9\u0621-\u063A\u0641-\u064A\u0660-\u0669]+/gu, " ").trim();
}

function buttonTone(raw: string): string {
  const label = normalizeLabel(raw);
  if (!label) return "primary";

  // Read-only actions stay blue, even when the subject is a payment or withdrawal.
  if (/^(?:عرض|تعديل|تحرير|معاينه|طباعه|مشاركه|تصدير|تنزيل|تحميل|مراجعه|استعراض|كشف|بحث|استعلام|التحقق|تحقق|فتح|print|preview|view|edit|export|download|share|search|open)(?:\s|$)/u.test(label)) return "primary";

  if (/^(?:تاكيد )?(?:الالغاء|الغاء|اغلاق|اغلق|اخفاء|عوده|العوده|رجوع|تحديث|اعاده (?:تحميل|تحديث)|تسجيل (?:الخروج|خروج)|خروج|انهاء|اعاده ضبط|مسح|cancel|close|back|refresh|reload|logout|sign out)(?:\s|$)/u.test(label)) return "neutral";

  // Reversals/removals take precedence over approval/payment words.
  if (/(?:^|\s)(?:ال)?(?:حذف|ازاله|عكس|رفض|انسحاب|الغاء نهائي|delete|remove|reverse|reject|withdraw membership)(?:\s|$)/u.test(label)) return "danger";

  if (/(?:^|\s)(?:ال)?(?:سداد|صرف|قبض|ايداع|دفع|تحصيل|استلام|ترحيل|سحب|مقبوض|مقبوضات|مدفوع|مدفوعات|دفعه|مستلم|مستلمه|تحويل|pay|payment|payout|deposit|receipt|disburse)(?:\s|$)/u.test(label)) return "payment";

  if (/(?:^|\s)(?:ال)?(?:حفظ|الحفظ|اعتماد|تاكيد|اضافه|انشاء|تسجيل|تثبيت|تنفيذ|اجراء|ارسال|توليد|save|approve|confirm|add|create|submit|send|execute)(?:\s|$)/u.test(label)) return "success";

  return "primary";
}

function isButtonLike(element: Element): boolean {
  // Card links are navigation surfaces, not action buttons. Preserve their
  // original background, heading and description colors.
  if (element.tagName === "A" && (
    element.closest("nav") ||
    element.querySelector("h1,h2,h3,h4,h5,h6,p,article,section,div,ul,ol,dl,table")
  )) return false;
  if (element.matches('button,input[type="button"],input[type="submit"],input[type="reset"],[role="button"]')) return true;
  if (element.tagName !== "A") return false;
  const tokens = (element.getAttribute("class") ?? "").split(/\s+/);
  // Leave ordinary text links alone; include explicitly styled button links.
  if (tokens.some(t => /^(?:btn(?:-|$)|button(?:-|$))/.test(t))) return true;
  const base = tokens.map(t => t.replace(/^!/, ""));
  const hasPadding = base.some(t => /^p(?:x|y|t|b|s|e|l|r)?-/.test(t));
  const hasShape = base.some(t => /^rounded(?:-|$)/.test(t));
  const hasSurface = base.some(t => /^(?:bg-|border(?:-|$))/.test(t));
  return hasPadding && hasShape && hasSurface;
}

function buttonLabel(element: Element): string {
  // Read only the visible action label or its accessibility label.
  // Never send or store labels outside this browser.
  const aria = element.getAttribute("aria-label")?.trim();
  const content = element instanceof HTMLInputElement ? element.value : element.textContent?.trim();
  return aria || content || element.getAttribute("title") || "";
}

export default function ManagementButtonTheme() {
  useEffect(() => {
    const root = document.body;
    if (!root) return;
    let frame = 0;
    function applyTheme() {
      frame = 0;
      for (const element of root.querySelectorAll(candidates)) {
        if (!isButtonLike(element)) continue;
        const tone = buttonTone(buttonLabel(element));
        if (element.getAttribute(toneAttribute) !== tone) {
          element.setAttribute(toneAttribute, tone);
        }
      }
      // React can repurpose a link; remove only our own visual marker.
      for (const element of root.querySelectorAll("[" + toneAttribute + "]")) {
        if (!isButtonLike(element)) element.removeAttribute(toneAttribute);
      }
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(applyTheme);
    }
    applyTheme();
    const observer = new MutationObserver(schedule);
    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "role", "type", "aria-label", "title", "value"],
    });
    return () => {
      observer.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      for (const element of root.querySelectorAll("[" + toneAttribute + "]")) {
        element.removeAttribute(toneAttribute);
      }
    };
  }, []);
  return null;
}
