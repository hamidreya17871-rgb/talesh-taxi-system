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
  printLayout?: LetterPrintLayoutConfig;
};

export type LetterPrintLayout = Partial<Record<'number' | 'date' | 'attachment' | 'motto' | 'content', { x?: number; y?: number }>>;
export type LetterPrintProfileKey = 'a4_letterhead' | 'a4_plain' | 'a5_letterhead' | 'a5_plain';
export type LetterPrintLayoutConfig = LetterPrintLayout | { profiles: Partial<Record<LetterPrintProfileKey, LetterPrintLayout>> };

export function getLetterPrintProfileKey(paperSize: 'A4' | 'A5', includeLetterhead: boolean): LetterPrintProfileKey {
  return `${paperSize.toLowerCase()}_${includeLetterhead ? 'letterhead' : 'plain'}` as LetterPrintProfileKey;
}

function layoutOffset(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(-30, Math.min(30, value)) : 0;
}

export function buildLetterPageHtml(title: string, input: LetterPageInput): string {
  const includeLetterhead = input.includeLetterhead !== false;
  const paperSize = input.paperSize ?? 'A4';
  const pageWidth = paperSize === 'A5' ? '148mm' : '210mm';
  const pageHeight = paperSize === 'A5' ? '210mm' : '297mm';
  const jalaliDate = isoToJalali(input.date);
  const dateText = jalaliDate
    ? toPersianDigits(`${jalaliDate.year}/${String(jalaliDate.month).padStart(2, '0')}/${String(jalaliDate.day).padStart(2, '0')}`)
    : '—';
  const attachmentText = input.attachment?.trim() ? input.attachment.trim() : "ندارد";
  const plainNumberText = toPersianDigits(String(input.letterNo));
  const storedLayout = input.printLayout ?? {};
  const profileKey = getLetterPrintProfileKey(paperSize, includeLetterhead);
  const layout = 'profiles' in storedLayout ? (storedLayout.profiles[profileKey] ?? {}) : storedLayout;
  const layoutCss = (selector: string, key: keyof LetterPrintLayout) => {
    const x = layoutOffset(layout[key]?.x);
    const y = layoutOffset(layout[key]?.y);
    return `${selector}{transform:translate(${x}mm,${y}mm)!important;}`;
  };
  const perLetterLayoutCss = [
    layoutCss('.page .field-number,.page.plain .field-number', 'number'),
    layoutCss('.page .field-date,.page.plain .field-date', 'date'),
    layoutCss('.page .field-attachment,.page.plain .field-attachment', 'attachment'),
    layoutCss('.page .plain-motto-art,.page.plain .plain-motto-art', 'motto'),
    // Move the text and its attached approval block as one flow; preserve the approval block's internal layout.
    layoutCss('.page .content .letter-flow,.page.plain .content .letter-flow', 'content'),
  ].join('\\n');
  const plainMetaHtml = `<div class="field field-number plain-secretariat-number">${escapeHtml(plainNumberText)}</div><div class="field field-date plain-secretariat-date">${escapeHtml(dateText)}</div><div class="field field-attachment plain-secretariat-attachment">${escapeHtml(toPersianDigits(attachmentText))}</div>`;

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
    /* Overlay values precisely inside the three printed header boxes. Coordinates are measured from the supplied A4 letterhead image. */
    .field { position:absolute; left:${paperSize === 'A5' ? '8mm' : '6.4mm'}; width:${paperSize === 'A5' ? '38.5mm' : '55.3mm'}; height:${paperSize === 'A5' ? '8.2mm' : '10mm'}; line-height:${paperSize === 'A5' ? '8.2mm' : '10mm'}; text-align:left; padding-left:${paperSize === 'A5' ? '1.5mm' : '2mm'}; direction:rtl; font-size:10.5pt; font-weight:700; color:#17211c; overflow:hidden; white-space:nowrap; }
    .field-number { top:${paperSize === 'A5' ? '5.7mm' : '7.8mm'}; }
    .field-date { top:${paperSize === 'A5' ? '14.4mm' : '20.1mm'}; }
    .field-attachment { top:${paperSize === 'A5' ? '23.4mm' : '32.3mm'}; }
    /* Keep a clean 10mm breathing space below the letterhead frame before the body text. */
    .content { position:absolute; top:${paperSize === 'A5' ? '58mm' : '82mm'}; left:${paperSize === 'A5' ? '12mm' : '17mm'}; right:${paperSize === 'A5' ? '12mm' : '17mm'}; bottom:${paperSize === 'A5' ? '41mm' : '58mm'}; overflow:hidden; direction:rtl; text-align:right; font-size:${paperSize === 'A5' ? '10.5pt' : '12.5pt'}; line-height:1.9; color:#202020; }
    .content h2 { font-size:13pt; margin:0 0 3mm; text-align:right; font-weight:800; }
    .content .correspondent { font-weight:700; margin:0 0 3mm; }
    .content p { margin:0 0 2.5mm; text-align:justify; }
    .page.plain .template-image { display:none; }
    .page.plain .field { display:block!important; width:${paperSize === 'A5' ? '38.5mm' : '55.3mm'}; height:${paperSize === 'A5' ? '8.2mm' : '10mm'}; line-height:${paperSize === 'A5' ? '8.2mm' : '10mm'}; left:${paperSize === 'A5' ? '8mm' : '6.4mm'}; padding-left:${paperSize === 'A5' ? '1.5mm' : '2mm'}; text-align:left; direction:rtl; font-size:10.5pt; font-weight:700; color:#17211c; overflow:hidden; white-space:nowrap; }
    .page.plain .field-number { top:${paperSize === 'A5' ? '10.7mm' : '7.8mm'}; transform:none; }
    .page.plain .field-date { top:${paperSize === 'A5' ? '19.4mm' : '20.1mm'}; transform:none; }
    .page.plain .field-attachment { top:${paperSize === 'A5' ? '28.4mm' : '32.3mm'}; transform:none; }
    .plain-header-fields { position:absolute; top:12mm; left:15mm; right:15mm; display:flex; justify-content:space-between; gap:8mm; direction:rtl; font-size:10.5pt; line-height:1.8; font-weight:700; color:#202020; white-space:nowrap; }
    .plain-motto-art { position:absolute; top:${paperSize === 'A5' ? '39.4mm' : '44mm'}; left:0; right:auto; display:block; width:${paperSize === 'A5' ? '148mm' : '210mm'}; height:${paperSize === 'A5' ? '18.3mm' : '26mm'}; margin:0; overflow:hidden; direction:ltr; }
    .plain-motto-art img { position:absolute; z-index:0; display:block; left:0; top:${paperSize === 'A5' ? '-35.1mm' : '-49.8mm'}; width:${paperSize === 'A5' ? '148mm' : '210mm'}; height:${paperSize === 'A5' ? '209.2mm' : '297mm'}; max-width:none; object-fit:fill; }
    .plain-motto-art .plain-motto-mask { position:absolute; z-index:2; display:block; background:#fff; pointer-events:none; }
    .plain-motto-art .plain-motto-mask-top { top:0; left:0; right:0; height:${paperSize === 'A5' ? '1.2mm' : '0'}; }
    .plain-motto-art .plain-motto-mask-left { top:0; bottom:0; left:0; width:${paperSize === 'A5' ? '2.2mm' : '0'}; }
    .plain-motto-art .plain-motto-mask-right { top:0; bottom:0; right:0; width:${paperSize === 'A5' ? '0.8mm' : '0'}; }
    .plain-motto .motto-title { border:1px solid #777; border-radius:1mm; padding:2mm 3mm; font-size:12pt; font-weight:700; line-height:1.6; }
    .plain-motto .motto-source { margin-top:1.5mm; font-size:9.5pt; font-weight:700; }
    .page.plain { display:block; position:relative; background:#fff; color:#202020; }
    ${paperSize === 'A5' ? '.page.plain > * { transform:translateY(5mm); } .page.plain .field-number,.page.plain .field-date,.page.plain .field-attachment,.page.plain .plain-motto-art,.page.plain .content { transform:none!important; }' : ''}
    .page.plain .content { display:block!important; visibility:visible!important; opacity:1!important; position:absolute!important; top:${paperSize === 'A5' ? '83.7mm' : '72mm'}!important; transform:none!important; left:${paperSize === 'A5' ? '10.6mm' : '15mm'}!important; right:${paperSize === 'A5' ? '10.6mm' : '15mm'}!important; bottom:${paperSize === 'A5' ? '19.7mm' : '28mm'}!important; padding-top:0!important; border:0!important; overflow:visible!important; z-index:1; color:#202020!important; background:transparent!important; }
    .page.plain .content h2,.page.plain .content p,.page.plain .content .plain-motto { display:block; visibility:visible; color:#202020!important; }
    ${input.footerCss ?? ''}
    ${perLetterLayoutCss}
    @media screen { body { background:#e9eeeb; padding:10px; } .page { margin:0 auto; box-shadow:0 2px 18px #0002; } }
    @media print {
      html,body { margin:0!important; padding:0!important; }
      .page { margin:0!important; box-shadow:none!important; }
      .page.plain { display:block!important; position:relative!important; width:${pageWidth}!important; height:${pageHeight}!important; overflow:visible!important; background:#fff!important; }
      .page.plain .content { display:block!important; visibility:visible!important; opacity:1!important; position:absolute!important; top:${paperSize === 'A5' ? '83.7mm' : '72mm'}!important; transform:none!important; left:${paperSize === 'A5' ? '10.6mm' : '15mm'}!important; right:${paperSize === 'A5' ? '10.6mm' : '15mm'}!important; bottom:${paperSize === 'A5' ? '19.7mm' : '28mm'}!important; padding-top:0!important; border:0!important; overflow:visible!important; color:#202020!important; z-index:1!important; }
    }
  </style>
</head>
<body>
  <div class="page${includeLetterhead ? '' : ' plain'}">
    ${includeLetterhead ? `<img class="template-image" src="${getLetterheadUrl()}" alt="سربرگ رسمی سازمان مدیریت حمل و نقل شهرداری تالش" /><div class="field field-number">${escapeHtml(toPersianDigits(String(input.letterNo)))}</div><div class="field field-date">${escapeHtml(dateText)}</div><div class="field field-attachment">${escapeHtml(toPersianDigits(attachmentText))}</div>` : plainMetaHtml}
    ${includeLetterhead ? '' : `<div class="plain-motto-art"><img src="${getLetterheadUrl()}" alt="کادر شعار رسمی سربرگ" /><span class="plain-motto-mask plain-motto-mask-top"></span><span class="plain-motto-mask plain-motto-mask-left"></span><span class="plain-motto-mask plain-motto-mask-right"></span></div>`}
    <div class="content">${input.contentHtml}</div>
    ${input.footerHtml ?? ''}
  </div>
</body>
</html>`;
}

export function openLetterPrintWindow(html: string): boolean {
  // Isolate the letter document from application CSS to prevent blank previews.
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
  const frame = document.createElement('iframe');
  frame.title = 'پیش‌نمایش نامه';
  frame.className = 'letter-print-frame';
  frame.setAttribute('loading', 'eager');
  const hostStyle = document.createElement('style');
  hostStyle.id = 'letter-print-host-style';
  hostStyle.textContent = '#letter-print-host{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;background:#e9eeeb;overflow:hidden;padding:10px}#letter-print-host .letter-print-toolbar{flex:0 0 auto;display:flex;justify-content:center;gap:12px;padding:10px;background:#fff;border-bottom:1px solid #d5dcd8}#letter-print-host .letter-print-toolbar button{min-height:44px;padding:8px 24px;border:0;border-radius:8px;font:700 15px Tahoma,Arial,sans-serif}#letter-print-host .letter-print-action{background:#176b4d;color:#fff}#letter-print-host .letter-print-action:disabled{opacity:.55}#letter-print-host .letter-print-close{background:#e5e9e7;color:#17211c}#letter-print-host .letter-print-frame{display:block;flex:1 1 auto;min-height:0;width:100%;border:0;background:#e9eeeb}';
  const cleanup = () => { host.remove(); hostStyle.remove(); window.removeEventListener('resize', setPreviewFit); };
  closeButton.addEventListener('click', cleanup);
  toolbar.append(printButton, closeButton);
  host.append(toolbar, frame);
  document.head.appendChild(hostStyle);
  document.body.appendChild(host);
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const nativePrint = (window as Window & { NativePrint?: { print?: (html: string, baseUrl: string) => void } }).NativePrint;
  const setPreviewFit = () => {
    const doc = frame.contentDocument;
    const page = doc?.querySelector<HTMLElement>('.page');
    if (!doc || !page) return;
    const availableWidth = Math.max(240, frame.clientWidth - 28);
    const pageWidth = page.getBoundingClientRect().width || page.offsetWidth;
    if (!pageWidth) return;
    page.style.zoom = String(Math.min(1, availableWidth / pageWidth));
    page.style.margin = '0 auto';
    doc.body.style.width = '100%';
    doc.body.style.height = 'auto';
    doc.body.style.minHeight = '100%';
    doc.body.style.padding = '12px 0';
    doc.body.style.boxSizing = 'border-box';
    doc.body.style.overflow = 'auto';
    doc.body.style.background = '#e9eeeb';
  };
  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    if (!doc) return;
    const images = Array.from(doc.images);
    Promise.all(images.map(image => {
      if (image.complete && image.naturalWidth > 0) return Promise.resolve();
      if (image.complete) return Promise.reject(new Error('بارگذاری تصویر سربرگ، مهر یا امضا ناموفق بود.'));
      return new Promise<void>((resolve, reject) => {
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => reject(new Error('بارگذاری تصویر سربرگ، مهر یا امضا ناموفق بود.')), { once: true });
      });
    })).then(() => { setPreviewFit(); printButton.disabled = false; }).catch(error => {
      printButton.disabled = true;
      window.alert(error instanceof Error ? error.message : 'آماده‌سازی پیش‌نمایش نامه ناموفق بود.');
    });
  });
  const previewStyle = parsed.createElement('style');
  previewStyle.textContent = '@media screen{html,body{width:100%!important;height:auto!important;min-height:100%}body{margin:0!important;padding:12px 0!important;box-sizing:border-box;overflow:auto!important;background:#e9eeeb!important}.page{margin:0 auto!important}}@media print{html,body{width:auto!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;background:#fff!important}body{overflow:visible!important}.page{zoom:1!important;margin:0!important;box-shadow:none!important}}';
  parsed.head.appendChild(previewStyle);
  printButton.disabled = true;
  window.addEventListener('resize', setPreviewFit);
  void (async () => {
    // Resolve same-origin print assets in the application document first, then
    // embed them into srcdoc. This avoids iframe-origin and Android WebView
    // failures when the print preview tries to fetch the letterhead image.
    await Promise.all(Array.from(parsed.images).map(async image => {
      const source = image.getAttribute('src')?.trim();
      if (!source || /^(data:|blob:)/i.test(source)) return;
      const assetUrl = new URL(source, window.location.href);
      if (assetUrl.origin !== window.location.origin) {
        throw new Error('تصویر چاپ باید از دامنه خود سامانه دریافت شود: ' + (image.alt || assetUrl.pathname));
      }
      const response = await fetch(assetUrl.toString(), { credentials: 'same-origin', cache: 'force-cache' });
      if (!response.ok) {
        throw new Error('دریافت تصویر چاپ ناموفق بود (' + response.status + '): ' + (image.alt || assetUrl.pathname));
      }
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('تبدیل تصویر چاپ ناموفق بود.'));
        reader.onerror = () => reject(new Error('خواندن تصویر چاپ ناموفق بود.'));
        reader.readAsDataURL(blob);
      });
      image.setAttribute('src', dataUrl);
    }));
    frame.srcdoc = '<!doctype html>\\n' + parsed.documentElement.outerHTML;
  })().catch(error => {
    printButton.disabled = true;
    window.alert(error instanceof Error ? error.message : 'آماده‌سازی تصویر چاپ ناموفق بود.');
  });
  printButton.addEventListener('click', async () => {
    if (nativePrint?.print) {
      printButton.disabled = true;
      const originalLabel = printButton.textContent;
      printButton.textContent = 'آماده‌سازی تصاویر برای چاپ…';
      try {
        const printDocument = new DOMParser().parseFromString(html, 'text/html');
        const imageElements = Array.from(printDocument.querySelectorAll('img'));
        await Promise.all(imageElements.map(async image => {
          const source = image.getAttribute('src')?.trim();
          if (!source || /^(data:|blob:)/i.test(source)) return;
          const assetUrl = new URL(source, window.location.href);
          const response = await fetch(assetUrl.toString(), { credentials: 'include' });
          if (!response.ok) throw new Error('دریافت تصویر مهر یا سربرگ ناموفق بود: ' + assetUrl.pathname);
          const blob = await response.blob();
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let binary = '';
          const chunkSize = 0x8000;
          for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
          image.setAttribute('src', 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + btoa(binary));
        }));
        nativePrint.print(printDocument.documentElement.outerHTML, 'https://localhost/');
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'آماده‌سازی تصاویر برای چاپ ناموفق بود.');
        printButton.disabled = false;
        printButton.textContent = originalLabel;
      }
      return;
    }
    const printWindow = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!printWindow || !doc?.querySelector('.page')) { window.alert('پیش‌نمایش نامه هنوز آماده نشده است.'); return; }
    if (!Array.from(doc.images).every(image => image.complete && image.naturalWidth > 0)) { window.alert('تصاویر نامه هنوز بارگذاری نشده‌اند. لطفاً چند لحظه صبر کنید.'); return; }
    const page = doc.querySelector<HTMLElement>('.page');
    if (page) page.style.zoom = '1';
    printWindow.focus();
    printWindow.print();
    window.setTimeout(setPreviewFit, 300);
  });
  return true;
}