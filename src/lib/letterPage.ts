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
  // Android WebView may ignore print() calls made from a tiny/hidden iframe.
  // Render the document in a same-page preview and call the top-level window.print()
  // directly from the visible print button, which preserves the app WebView.
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const host = document.createElement('section');
  host.id = 'letter-print-host';
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-label', 'پیش‌نمایش چاپ نامه');

  const toolbar = document.createElement('div');
  toolbar.className = 'letter-print-toolbar';
  const printButton = document.createElement('button');
  printButton.type = 'button';
  printButton.textContent = 'چاپ نامه';
  printButton.className = 'letter-print-action';
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.textContent = 'بازگشت';
  closeButton.className = 'letter-print-close';
  toolbar.append(printButton, closeButton);

  const preview = document.createElement('div');
  preview.className = 'letter-print-preview';
  preview.innerHTML = parsed.body.innerHTML;
  host.append(toolbar, preview);

  const injectedStyles = Array.from(parsed.head.querySelectorAll('style')).map(source => {
    const style = document.createElement('style');
    style.textContent = source.textContent ?? '';
    return style;
  });
  const hostStyle = document.createElement('style');
  hostStyle.id = 'letter-print-host-style';
  hostStyle.textContent = `
    #letter-print-host { position:fixed; inset:0; z-index:2147483647; display:flex; flex-direction:column; background:#e9eeeb; overflow:auto; padding:10px; }
    #letter-print-host .letter-print-toolbar { position:sticky; top:0; z-index:5; display:flex; justify-content:center; gap:12px; padding:10px; background:#fff; border-bottom:1px solid #d5dcd8; }
    #letter-print-host .letter-print-toolbar button { min-height:44px; padding:8px 24px; border:0; border-radius:8px; font:700 15px Tahoma,Arial,sans-serif; cursor:pointer; }
    #letter-print-host .letter-print-action { background:#176b4d; color:#fff; }
    #letter-print-host .letter-print-close { background:#e5e9e7; color:#17211c; }
    #letter-print-host .letter-print-preview { flex:1; overflow:auto; }
    @media print {
      html, body { width:auto!important; height:auto!important; margin:0!important; padding:0!important; background:#fff!important; }
      body > *:not(#letter-print-host) { display:none!important; }
      #letter-print-host { position:static!important; display:block!important; inset:auto!important; width:auto!important; height:auto!important; overflow:visible!important; padding:0!important; margin:0!important; background:#fff!important; }
      #letter-print-host .letter-print-toolbar { display:none!important; }
      #letter-print-host .letter-print-preview { display:block!important; overflow:visible!important; }
    }
  `;

  const cleanup = () => {
    host.remove();
    hostStyle.remove();
    injectedStyles.forEach(style => style.remove());
  };
  closeButton.addEventListener('click', cleanup);
  printButton.addEventListener('click', () => {
    // Keep this call synchronous in the real user click for Android WebView.
    window.focus();
    window.print();
  });

  document.head.append(hostStyle, ...injectedStyles);
  document.body.appendChild(host);

  const images = Array.from(preview.images);
  void Promise.all(images.map(image => {
    if (image.complete) {
      return image.naturalWidth > 0
        ? Promise.resolve()
        : Promise.reject(new Error('بارگذاری تصویر مهر، امضا یا سربرگ ناموفق بود.'));
    }
    return new Promise<void>((resolve, reject) => {
      image.addEventListener('load', () => resolve(), { once: true });
      image.addEventListener('error', () => reject(new Error('بارگذاری تصویر مهر، امضا یا سربرگ ناموفق بود.')), { once: true });
    });
  })).then(() => {
    printButton.disabled = false;
  }).catch(error => {
    printButton.disabled = true;
    window.alert(error instanceof Error ? error.message : 'آماده‌سازی تصویر نامه ناموفق بود.');
  });

  printButton.disabled = images.some(image => !image.complete);
  return true;
}
