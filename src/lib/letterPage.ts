import { isoToJalali, toPersianDigits } from '@/lib/jalali';

const LETTERHEAD_FILE = '/file_00000000b04481f4b5dfa592b07ecabc.png';

function getLetterheadUrl(): string {
  // The print document is opened as about:blank; use an absolute same-origin URL
  // so the browser never resolves the letterhead against the blank document URL.
  return new URL(LETTERHEAD_FILE, window.location.origin).toString();
}

export const LETTER_INK = '#182b28';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function paragraphsHtml(text: string): string {
  return text
    .split(/\n+/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => `<p>${escapeHtml(line)}</p>`)
    .join('\n');
}

export type LetterPageInput = {
  letterNo: number | string;
  date: string;
  attachment?: string | null;
  contentHtml: string;
  footerHtml?: string;
  footerCss?: string;
  includeLetterhead?: boolean;
  paperSize?: 'A4' | 'A5';
};

export function buildLetterPageHtml(title: string, input: LetterPageInput): string {
  const includeLetterhead = input.includeLetterhead !== false;
  const paperSize = input.paperSize ?? 'A4';
  const pageWidth = paperSize === 'A5' ? '148mm' : '210mm';
  const pageHeight = paperSize === 'A5' ? '210mm' : '297mm';
  const jalaliDate = isoToJalali(input.date);
  const dateText = jalaliDate
    ? toPersianDigits(`${jalaliDate.year}/${String(jalaliDate.month).padStart(2, '0')}/${String(jalaliDate.day).padStart(2, '0')}`)
    : '—';
  const attachmentText = input.attachment?.trim() ? input.attachment.trim() : 'ندارد';

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: ${paperSize} portrait; margin: 0; }
    * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: ${pageWidth}; height: ${pageHeight}; }
    body { font-family: Tahoma, Arial, sans-serif; color: ${LETTER_INK}; }
    .page { position: relative; width: ${pageWidth}; height: ${pageHeight}; overflow: hidden; background: #fff; }
    .template-image { position:absolute; inset:0; display:block; width:100%; height:100%; object-fit:fill; }
    .field { position:absolute; left:7mm; width:35mm; height:9mm; line-height:9mm; text-align:center; font-size:10.5pt; font-weight:700; color:#17211c; overflow:hidden; white-space:nowrap; }
    .field-number { top:8.6mm; }
    .field-date { top:20.8mm; }
    .field-attachment { top:32.9mm; }
    .content { position:absolute; top:84mm; left:17mm; right:17mm; bottom:58mm; overflow:hidden; direction:rtl; text-align:right; font-size:12.5pt; line-height:1.9; color:#202020; }
    .content h2 { font-size:13pt; margin:0 0 3mm; text-align:right; font-weight:800; }
    .content .correspondent { font-weight:700; margin:0 0 3mm; }
    .content p { margin:0 0 2.5mm; text-align:justify; }
    .page.plain .template-image,.page.plain .field { display:none; }
    .plain-motto { margin:0 0 6mm; text-align:center; color:#202020; }
    .plain-motto .motto-title { border:1px solid #777; border-radius:1mm; padding:2mm 3mm; font-size:12pt; font-weight:700; line-height:1.6; }
    .plain-motto .motto-source { margin-top:1.5mm; font-size:9.5pt; font-weight:700; }
    .page.plain .content { top:15mm; left:15mm; right:15mm; bottom:58mm; }
    ${input.footerCss ?? ''}
    @media screen { body { background:#e9eeeb; padding:10px; } .page { margin:0 auto; box-shadow:0 2px 18px #0002; } }
    @media print { html,body { margin:0!important; padding:0!important; } .page { margin:0!important; box-shadow:none!important; } }
  </style>
</head>
<body>
  <div class="page${includeLetterhead ? '' : ' plain'}">
    ${includeLetterhead ? `<img class="template-image" src="${getLetterheadUrl()}" alt="سربرگ رسمی سازمان مدیریت حمل و نقل شهرداری تالش" /><div class="field field-number">${escapeHtml(String(input.letterNo))}</div><div class="field field-date">${escapeHtml(dateText)}</div><div class="field field-attachment">${escapeHtml(attachmentText)}</div>` : ''}
    <div class="content">${includeLetterhead ? '' : '<div class="plain-motto"><div class="motto-title">اقتصاد مقاومتی در سایه وحدت ملی و امنیت ملی</div><div class="motto-source">(مقام معظم رهبری)</div></div>'}${input.contentHtml}</div>
    ${input.footerHtml ?? ''}
  </div>
</body>
</html>`;
}

export function openLetterPrintWindow(html: string): boolean {
  // Avoid window.open('_blank') in Android WebView/HTML-to-APK wrappers:
  // some wrappers route blank target windows to an external URL handler.
  // A same-document iframe keeps printing inside the installed application.
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'پیش‌نمایش چاپ نامه');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '1px';
  frame.style.height = '1px';
  frame.style.border = '0';
  frame.style.opacity = '0';
  frame.style.pointerEvents = 'none';
  document.body.appendChild(frame);

  const printDocument = frame.contentDocument;
  const printWindow = frame.contentWindow;
  if (!printDocument || !printWindow) {
    frame.remove();
    return false;
  }

  const cleanup = () => {
    frame.remove();
  };

  const showPrintError = (message: string) => {
    cleanup();
    window.alert(message);
  };

  const writeAndPrint = async () => {
    try {
      printDocument.open();
      printDocument.write(html);
      printDocument.close();

      const images = Array.from(printDocument.images);
      await Promise.all(images.map(async image => {
        if (!image.complete) await new Promise<void>((resolve, reject) => {
          image.addEventListener('load', () => resolve(), { once: true });
          image.addEventListener('error', () => reject(new Error('بارگذاری تصویر مهر، امضا یا سربرگ ناموفق بود.')), { once: true });
        });
        if (image.naturalWidth === 0) {
          throw new Error(image.classList.contains('template-image')
            ? 'تصویر سربرگ رسمی بارگذاری نشد؛ چاپ متوقف شد.'
            : 'تصویر مهر یا امضای رسمی بارگذاری نشد؛ چاپ متوقف شد.');
        }
        if (typeof image.decode === 'function') {
          await image.decode().catch(() => {
            if (image.naturalWidth === 0) throw new Error('آماده‌سازی تصویر مهر، امضا یا سربرگ ناموفق بود.');
          });
        }
      }));

      if (printDocument.fonts?.ready) await printDocument.fonts.ready;
      printWindow.addEventListener('afterprint', cleanup, { once: true });
      printWindow.focus();
      printWindow.print();
      // Some Android WebView versions do not dispatch afterprint.
      window.setTimeout(cleanup, 120000);
    } catch (error) {
      showPrintError(error instanceof Error ? error.message : 'آماده‌سازی چاپ ناموفق بود.');
    }
  };

  void writeAndPrint();
  return true;
}
