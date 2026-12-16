import { todayIso } from '@/lib/format';
import { buildLetterPageHtml, escapeHtml, openLetterPrintWindow, paragraphsHtml, type LetterPrintLayoutConfig } from '@/lib/letterPage';
import { municipalSealSvg } from '@/lib/municipalSeal';
import { toPersianDigits } from '@/lib/jalali';

export type LetterheadData = {
  letterNo: number | string;
  date: string;
  subject: string;
  body: string;
  correspondent?: string;
  attachment?: string | null;
  direction: 'incoming' | 'outgoing';
  includeLetterhead?: boolean;
  paperSize?: 'A4' | 'A5';
  managerApproved?: boolean;
  previewOfficialSeal?: boolean;
  managerName?: string;
  managerSignature?: string | null;
  printLayout?: LetterPrintLayoutConfig;
};

export function buildLetterHtml(data: LetterheadData): string {
  const correspondentLabel = data.direction === 'incoming' ? 'فرستنده' : 'گیرنده';
  const correspondentHtml = data.correspondent
    ? `<p class="correspondent">${escapeHtml(correspondentLabel)}: ${escapeHtml(toPersianDigits(data.correspondent))}</p>`
    : '';
  const managerSignatureHtml = data.managerSignature
    ? '<img class="hand-signature" src="' + escapeHtml(data.managerSignature) + '" alt="امضای مدیر" />'
    : '';
  const managerDisplayName = data.managerName?.trim() || 'اسحاق قربانی';
  const showOfficialSeal = data.managerApproved === true || data.previewOfficialSeal === true;
  const approvalHtml = data.direction === 'outgoing'
    ? `<div class="approval-signature"><div class="manager-identity"><div class="manager-title-group"><div class="manager-name-line"><div class="manager-name">${escapeHtml(managerDisplayName)}</div>${showOfficialSeal ? managerSignatureHtml : ''}</div><div class="manager-title-primary">سرپرست سازمان مدیریت</div><div class="manager-title-secondary">حمل و نقل شهرداری تالش</div>${showOfficialSeal ? `<div class="seal">${municipalSealSvg('official')}</div>` : ''}</div></div></div>`
    : '';
  const previewWatermarkHtml = data.previewOfficialSeal === true
    ? '<div class="test-watermark">نمونه آزمایشی ـ فاقد اعتبار اداری</div>'
    : '';
  const previewWatermarkCss = data.previewOfficialSeal === true
    ? '.test-watermark{position:absolute;left:0;right:0;bottom:2mm;z-index:5;text-align:center;font-size:10pt;font-weight:800;color:#a21c1c;border:1px solid #a21c1c;padding:1.5mm 0;background:rgba(255,255,255,.92);letter-spacing:.2px}'
    : '';
  const approvalCss = `.page.plain .letter-copy{position:relative!important;top:-3mm!important}` + `.content{bottom:10mm!important;overflow:visible!important}.content p:last-of-type{margin-bottom:0!important}.approval-signature{position:relative!important;width:72mm!important;min-height:28mm!important;height:auto!important;margin:5mm auto 0 13mm!important;display:block!important;visibility:visible!important;opacity:1!important;text-align:center!important;color:#182b28!important;z-index:2!important;isolation:isolate;break-inside:avoid;page-break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}.page.plain .approval-signature{margin-left:15mm!important}.approval-signature .manager-identity{position:relative!important;width:100%!important;display:flex!important;flex-direction:column!important;align-items:center!important;text-align:center!important;padding:0!important;background:transparent!important}.approval-signature .manager-title-group{position:relative!important;display:flex!important;flex-direction:column!important;align-items:center!important;width:max-content!important;max-width:100%!important;margin:0 auto!important}.approval-signature .manager-name-line{position:relative!important;display:block!important;min-width:42mm!important;min-height:8mm!important;margin:0 auto 0!important;text-align:center!important}.approval-signature .manager-name{position:relative!important;z-index:2!important;display:block!important;width:100%!important;margin:0!important;padding:0!important;text-align:center!important;color:#182b28!important;opacity:1!important;font-size:10pt!important;font-weight:800!important;line-height:1.6!important}.approval-signature .hand-signature{position:absolute!important;z-index:1!important;left:50%!important;right:auto!important;top:50%!important;transform:translate(-50%,-50%)!important;width:50mm!important;height:16mm!important;object-fit:contain!important;opacity:.72!important;pointer-events:none!important}.approval-signature .manager-title-primary,.approval-signature .manager-title-secondary{position:relative!important;z-index:2!important;display:block!important;width:100%!important;margin:0!important;text-align:center!important;white-space:nowrap!important;color:#182b28!important;opacity:1!important;font-size:9pt!important;font-weight:700!important;line-height:1.5!important}.approval-signature .seal{position:absolute!important;top:8mm!important;left:50%!important;transform:translateX(-50%)!important;display:block!important;flex:none!important;width:32mm!important;height:auto!important;margin:0!important;opacity:.78!important;mix-blend-mode:multiply!important;z-index:3!important;pointer-events:none!important}.approval-signature .seal svg,.approval-signature .seal img{display:block!important;width:100%!important;height:auto!important;margin:0 auto!important}`;
  const contentHtml = `<div class="letter-flow"><div class="letter-copy"><h2>موضوع: ${escapeHtml(toPersianDigits(data.subject))}</h2>${correspondentHtml}${paragraphsHtml(toPersianDigits(data.body))}</div>${approvalHtml}</div>`;

  return buildLetterPageHtml(`نامه شماره ${data.letterNo}`, {
    letterNo: data.letterNo,
    date: data.date || todayIso(),
    attachment: data.attachment,
    contentHtml,
    footerCss: approvalCss + previewWatermarkCss,
    footerHtml: previewWatermarkHtml,
    includeLetterhead: data.includeLetterhead,
    paperSize: data.paperSize,
    printLayout: data.printLayout,
  });
}

export function printLetter(data: LetterheadData): boolean {
  return openLetterPrintWindow(buildLetterHtml(data));
}
