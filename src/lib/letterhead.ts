import { todayIso } from '@/lib/format';
import { buildLetterPageHtml, escapeHtml, openLetterPrintWindow, paragraphsHtml } from '@/lib/letterPage';
import { municipalSealSvg } from '@/lib/municipalSeal';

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
};

export function buildLetterHtml(data: LetterheadData): string {
  const correspondentLabel = data.direction === 'incoming' ? 'فرستنده' : 'گیرنده';
  const correspondentHtml = data.correspondent
    ? `<p class="correspondent">${escapeHtml(correspondentLabel)}: ${escapeHtml(data.correspondent)}</p>`
    : '';
  const managerSignatureHtml = data.managerSignature
    ? '<img class="hand-signature" src="' + escapeHtml(data.managerSignature) + '" alt="امضای مدیر" />'
    : '';
  const managerDisplayName = data.managerName?.trim() || 'اسحاق قربانی';
  const showOfficialSeal = data.managerApproved === true || data.previewOfficialSeal === true;
  const approvalHtml = data.direction === 'outgoing'
    ? `<div class="approval-signature"><div class="manager-identity"><div class="manager-title-group"><div class="manager-name">${escapeHtml(managerDisplayName)}</div><div class="manager-title-primary">سرپرست سازمان مدیریت</div><div class="manager-title-secondary">حمل و نقل شهرداری تالش</div></div></div>${showOfficialSeal ? `<div class="signature-overlay">${managerSignatureHtml}<div class="seal">${municipalSealSvg('official')}</div></div>` : ''}</div>`
    : '';
  const previewWatermarkHtml = data.previewOfficialSeal === true
    ? '<div class="test-watermark">نمونه آزمایشی ـ فاقد اعتبار اداری</div>'
    : '';
  const previewWatermarkCss = data.previewOfficialSeal === true
    ? '.test-watermark{position:absolute;left:0;right:0;bottom:2mm;z-index:5;text-align:center;font-size:10pt;font-weight:800;color:#a21c1c;border:1px solid #a21c1c;padding:1.5mm 0;background:rgba(255,255,255,.92);letter-spacing:.2px}'
    : '';
  const approvalCss = `.content{bottom:10mm!important;overflow:visible!important}.approval-signature{position:relative!important;right:auto!important;left:auto!important;top:auto!important;bottom:auto!important;width:72mm!important;height:37mm!important;margin-top:20mm!important;margin-right:auto!important;margin-left:13mm!important;display:block!important;visibility:visible!important;opacity:1!important;text-align:right!important;font-size:10pt;font-weight:700;line-height:1.65;color:#182b28!important;z-index:2!important;isolation:isolate;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}.page.plain .approval-signature{margin-left:15mm!important}.approval-signature .manager-identity{position:relative!important;top:auto!important;right:auto!important;left:auto!important;bottom:auto!important;width:100%!important;height:auto!important;z-index:3!important;display:flex!important;visibility:visible!important;opacity:1!important;flex-direction:column;justify-content:flex-start!important;align-items:flex-end!important;text-align:right!important;padding:0!important;background:transparent}.approval-signature .manager-title-group{position:relative;display:flex;flex-direction:column;align-items:stretch;width:max-content;max-width:100%;margin-left:auto}.approval-signature .manager-name{position:relative;z-index:3;width:100%!important;padding:0!important;text-align:center!important;transform:none!important;margin:0!important;color:#182b28!important;opacity:1!important;font-weight:800!important}.approval-signature .manager-title-primary,.approval-signature .manager-title-secondary{position:relative;z-index:3;width:100%;font-size:9pt;line-height:1.5;text-align:right!important;white-space:nowrap;color:#182b28!important;opacity:1!important;font-weight:700!important}.approval-signature .signature-overlay{position:absolute;top:17mm!important;left:0!important;right:auto!important;width:72mm!important;height:20mm!important;z-index:1!important;pointer-events:none}.approval-signature .hand-signature{position:absolute;left:0!important;right:auto!important;top:0!important;width:35mm;height:19mm;object-fit:contain;opacity:.94;z-index:1!important}.approval-signature .seal{position:absolute;left:39mm!important;right:auto!important;top:0!important;width:20mm;opacity:.9;mix-blend-mode:multiply;z-index:1!important}.approval-signature .seal svg,.approval-signature .seal img{display:block;width:100%;height:auto}`;
  const contentHtml = `<h2>موضوع: ${escapeHtml(data.subject)}</h2>${correspondentHtml}${paragraphsHtml(data.body)}`;

  return buildLetterPageHtml(`نامه شماره ${data.letterNo}`, {
    letterNo: data.letterNo,
    date: data.date || todayIso(),
    attachment: data.attachment,
    contentHtml: contentHtml + approvalHtml,
    footerCss: approvalCss + previewWatermarkCss,
    footerHtml: previewWatermarkHtml,
    includeLetterhead: data.includeLetterhead,
    paperSize: data.paperSize,
  });
}

export function printLetter(data: LetterheadData): boolean {
  return openLetterPrintWindow(buildLetterHtml(data));
}
