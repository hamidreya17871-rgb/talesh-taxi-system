// Preview-only branch: validate leave-letter A4/A5 approval layout before production.
import { formatPersianDate, todayIso } from '@/lib/format';
import { buildLetterPageHtml, openLetterPrintWindow, paragraphsHtml, LETTER_INK, escapeHtml } from '@/lib/letterPage';

export type LeaveLetterFields = {
  driverName: string;
  vehicleModel: string;
  plate: string;
  startDate: string;
  endDate: string;
  days: number;
  origin: string;
  destinationProvince: string;
  destinationCity: string;
};

export function buildDefaultLetterBody(fields: LeaveLetterFields): string {
  const start = formatPersianDate(fields.startDate);
  const end = formatPersianDate(fields.endDate);
  return `بدینوسیله آقای ${fields.driverName} راننده تاکسی شهری خودرو ${fields.vehicleModel} به شماره پلاک ${fields.plate} از تاریخ ${start} لغایت ${end} به مدت ${fields.days} روز جهت مسافرت از مبدا ${fields.origin} به مقصد استان ${fields.destinationProvince} شهر ${fields.destinationCity} مجاز به تردد بوده و در وقت مقرر مراجعه نمایند.`;
}

export function buildLeaveLetterHtml(
  letterNo: number,
  body: string,
  includeLetterhead = true,
  attachment?: string | null,
  paperSize: 'A4' | 'A5' = 'A4',
  signatureDataUrl?: string | null,
  managerName?: string,
): string {
  const signatureHtml = signatureDataUrl
    ? '<img class="hand-signature" src="' + escapeHtml(signatureDataUrl) + '" alt="امضای مدیر سازمان" />'
    : '';
  const footerHtml = `
    <div class="leave-approval">
      <div class="manager-identity">
        <div class="manager-name-wrap">
          <div class="manager-name">${escapeHtml(managerName?.trim() || 'مدیر سازمان')}</div>
          ${signatureHtml}
        </div>
        <div class="manager-title">سرپرست سازمان مدیریت<br>حمل و نقل شهرداری تالش</div>
      </div>
      <div class="seal"><img class="leave-permit-seal" src="/leave-permit-seal.png" alt="مهر مجوز تردد" /></div>
    </div>`;
  const footerCss = `.content{bottom:28mm;text-align:center}.content h2{text-align:center}.content p{text-align:center}.leave-approval{position:relative;direction:rtl;margin-top:20mm;margin-left:6mm;margin-right:auto;width:72mm;min-height:30mm;text-align:center;font-size:10pt;font-weight:700;line-height:1.65;color:${LETTER_INK};z-index:4;overflow:visible}.leave-approval .manager-identity{position:relative;display:block;width:68mm;margin:0 auto;padding-top:1mm;direction:rtl;text-align:center;z-index:2}.leave-approval .manager-name-wrap{position:relative;display:table;margin:0 auto;direction:rtl;z-index:2}.leave-approval .manager-name{position:relative;z-index:3;direction:rtl}.leave-approval .manager-title{position:relative;z-index:1;direction:rtl;font-size:9pt;line-height:1.5;margin:0}.leave-approval .hand-signature{position:absolute;z-index:2;left:50%;top:50%;transform:translate(-50%,-50%);width:46mm;height:14mm;object-fit:contain;background:transparent;mix-blend-mode:multiply;pointer-events:none}.leave-approval .seal{position:relative;z-index:3;display:block;margin:2mm auto 0;width:32mm;height:auto;overflow:visible;pointer-events:none}.leave-approval .seal img{display:block;width:100%;height:auto;max-height:none;object-fit:contain;mix-blend-mode:multiply}`;

  return buildLetterPageHtml(`نامه شماره ${letterNo}`, {
    letterNo,
    date: todayIso(),
    attachment,
    contentHtml: `<h2>موضوع: مجوز تردد</h2>${paragraphsHtml(body)}${footerHtml}`,
    footerCss,
    includeLetterhead,
    paperSize,
  });
}

export function printLeaveLetter(
  letterNo: number,
  body: string,
  includeLetterhead = true,
  attachment?: string | null,
  paperSize: 'A4' | 'A5' = 'A4',
  signatureDataUrl?: string | null,
  managerName?: string,
): boolean {
  return openLetterPrintWindow(buildLeaveLetterHtml(letterNo, body, includeLetterhead, attachment, paperSize, signatureDataUrl, managerName));
}
