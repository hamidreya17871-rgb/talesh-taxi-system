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
  const attachmentText = input.attachment?.trim() ? input.attachment.trim() : "ندارد";
  const plainNumberText = toPersianDigits(String(input.letterNo));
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
    .field { position:absolute; left:6.4mm; width:55.3mm; height:10mm; line-height:10mm; text-align:left; padding-left:2mm; direction:rtl; font-size:10.5pt; font-weight:700; color:#17211c; overflow:hidden; white-space:nowrap; }
    .field-number { top:7.8mm; }
    .field-date { top:20.1mm; }
    .field-attachment { top:32.3mm; }
    /* Keep a clean 10mm breathing space below the letterhead frame before the body text. */
    .content { position:absolute; top:82mm; left:17mm; right:17mm; bottom:58mm; overflow:hidden; direction:rtl; text-align:right; font-size:12.5pt; line-height:1.9; color:#202020; }
    .content h2 { font-size:13pt; margin:0 0 3mm; text-align:right; font-weight:800; }
    .content .correspondent { font-weight:700; margin:0 0 3mm; }
    .content p { margin:0 0 2.5mm; text-align:justify; }
    .page.plain .template-image { display:none; }
    .page.plain .field { display:block!important; width:55.3mm; height:10mm; line-height:10mm; left:6.4mm; padding-left:2mm; text-align:left; direction:rtl; font-size:8pt; font-weight:700; color:#17211c; overflow:visible; white-space:nowrap; }
    .page.plain .field-number { top:7.8mm; }
    .page.plain .field-date { top:20.1mm; }
    .page.plain .field-attachment { top:32.3mm; }
    .plain-header-fields { position:absolute; top:12mm; left:15mm; right:15mm; display:flex; justify-content:space-between; gap:8mm; direction:rtl; font-size:10.5pt; line-height:1.8; font-weight:700; color:#202020; white-space:nowrap; }
    .plain-motto-art { position:relative; display:block; width:calc(100% + 30mm); height:26mm; margin:0 -15mm 2mm; overflow:hidden; direction:ltr; }
    .plain-motto-art img { position:absolute; z-index:0; display:block; left:0; top:-49.8mm; width:210mm; height:297mm; max-width:none; object-fit:fill; }\n     .plain-motto-art .plain-motto-mask { position:absolute; z-index:2; display:block; background:#fff; pointer-events:none; }\n     .plain-motto-art .plain-motto-mask-top { top:0; left:0; right:0; height:2.4mm; }\n     .plain-motto-art .plain-motto-mask-left { top:0; bottom:0; left:0; width:3.2mm; }\n     .plain-motto-art .plain-motto-mask-right { top:0; bottom:0; right:0; width:3.2mm; }
    .plain-motto .motto-title { border:1px solid #777; border-radius:1mm; padding:2mm 3mm; font-size:12pt; font-weight:700; line-height:1.6; }
    .plain-motto .motto-source { margin-top:1.5mm; font-size:9.5pt; font-weight:700; }
    .page.plain { display:block; position:relative; background:#fff; color:#202020; }
    .page.plain .content { display:block!important; visibility:visible!important; opacity:1!important; position:absolute!important; top:44mm!important; left:15mm!important; right:15mm!important; bottom:28mm!important; overflow:visible!important; z-index:1; color:#202020!important; background:transparent!important; }
    .page.plain .content h2,.page.plain .content p,.page.plain .content .plain-motto { display:block; visibility:visible; color:#202020!important; }
    ${input.footerCss ?? ''}
    @media screen { body { background:#e9eeeb; padding:10px; } .page { margin:0 auto; box-shadow:0 2px 18px #0002; } }
    @media print {
      html,body { margin:0!important; padding:0!important; }
      .page { margin:0!important; box-shadow:none!important; }
      .page.plain { display:block!important; position:relative!important; width:${pageWidth}!important; height:${pageHeight}!important; overflow:visible!important; background:#fff!important; }
      .page.plain .content { display:block!important; visibility:visible!important; opacity:1!important; position:absolute!important; top:44mm!important; left:15mm!important; right:15mm!important; bottom:28mm!important; overflow:visible!important; color:#202020!important; z-index:1!important; }
    }
  </style>
</head>
<body>
  <div class="page${includeLetterhead ? '' : ' plain'}">
    ${includeLetterhead ? `<img class="template-image" src="${getLetterheadUrl()}" alt="سربرگ رسمی سازمان مدیریت حمل و نقل شهرداری تالش" /><div class="field field-number">${escapeHtml(toPersianDigits(String(input.letterNo)))}</div><div class="field field-date">${escapeHtml(dateText)}</div><div class="field field-attachment">${escapeHtml(toPersianDigits(attachmentText))}</div>` : plainMetaHtml}
    <div class="content">${includeLetterhead ? '' : `<div class="plain-motto-art"><img src="${getLetterheadUrl()}" alt="کادر شعار رسمی سربرگ" /><span class="plain-motto-mask plain-motto-mask-top"></span><span class="plain-motto-mask plain-motto-mask-left"></span><span class="plain-motto-mask plain-motto-mask-right"></span></div>`}${input.contentHtml}</div>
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
  const page = preview.querySelector<HTMLElement>('.page');
  const pageFrame = document.createElement('div');
  pageFrame.className = 'letter-print-page-frame';
  if (page) {
    page.parentElement?.insertBefore(pageFrame, page);
    pageFrame.appendChild(page);
  }
  host.append(toolbar, preview);

  // Scope the generated letter CSS to the preview. In particular, the source
  // document's html/body dimensions must never resize the actual app viewport.
  const injectedStyles = Array.from(parsed.head.querySelectorAll('style')).map(source => {
    const style = document.createElement('style');
    const temporaryStyle = document.createElement('style');
    temporaryStyle.textContent = source.textContent ?? '';
    document.head.appendChild(temporaryStyle);
    const sheet = temporaryStyle.sheet;
    if (sheet) {
      const scopeRules = (rules: CSSRuleList) => {
        Array.from(rules).forEach(rule => {
          if (rule.type === 1) {
            const styleRule = rule as CSSStyleRule;
            styleRule.selectorText = styleRule.selectorText.split(',').map(selector => {
              const trimmed = selector.trim();
              if (trimmed === 'html' || trimmed === 'body') {
                return '#letter-print-host .letter-print-preview';
              }
              if (/^(html|body)\s/.test(trimmed)) {
                return '#letter-print-host .letter-print-preview' + trimmed.replace(/^(html|body)/, '');
              }
              return '#letter-print-host .letter-print-preview ' + trimmed;
            }).join(', ');
          } else if ('cssRules' in rule) {
            scopeRules((rule as CSSGroupingRule).cssRules);
          }
        });
      };
      scopeRules(sheet.cssRules);
      style.textContent = Array.from(sheet.cssRules).map(rule => rule.cssText).join('\n');
    } else {
      style.textContent = source.textContent ?? '';
    }
    temporaryStyle.remove();
    return style;
  });
  const hostStyle = document.createElement('style');
  hostStyle.id = 'letter-print-host-style';
  hostStyle.textContent = `
    #letter-print-host { position:fixed; inset:0; z-index:2147483647; display:flex; flex-direction:column; background:#e9eeeb; overflow:hidden; padding:10px; }
    #letter-print-host .letter-print-toolbar { position:relative; flex:0 0 auto; z-index:5; display:flex; justify-content:center; gap:12px; padding:10px; background:#fff; border-bottom:1px solid #d5dcd8; }
    #letter-print-host .letter-print-toolbar button { min-height:44px; padding:8px 24px; border:0; border-radius:8px; font:700 15px Tahoma,Arial,sans-serif; cursor:pointer; }
    #letter-print-host .letter-print-action { background:#176b4d; color:#fff; }
    #letter-print-host .letter-print-close { background:#e5e9e7; color:#17211c; }
    #letter-print-host .letter-print-preview { flex:1 1 auto; min-height:0; width:100%!important; height:auto!important; margin:0!important; padding:12px 0!important; box-sizing:border-box; overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; }
    #letter-print-host .letter-print-page-frame { position:relative; width:100%; margin:0 auto; }
    #letter-print-host .letter-print-page-frame > .page { position:absolute!important; top:0!important; left:50%!important; margin:0!important; transform-origin:top center; }
    @media print {
      html, body { width:auto!important; height:auto!important; margin:0!important; padding:0!important; background:#fff!important; }
      body > *:not(#letter-print-host) { display:none!important; }
      #letter-print-host { position:static!important; display:block!important; inset:auto!important; width:auto!important; height:auto!important; overflow:visible!important; padding:0!important; margin:0!important; background:#fff!important; }
      #letter-print-host .letter-print-toolbar { display:none!important; }
      #letter-print-host .letter-print-preview { display:block!important; width:auto!important; height:auto!important; min-height:0!important; overflow:visible!important; padding:0!important; }
      #letter-print-host .letter-print-page-frame { width:auto!important; height:auto!important; }
      #letter-print-host .letter-print-page-frame > .page { position:relative!important; top:auto!important; left:auto!important; transform:none!important; margin:0!important; }
    }
  `;

  const updatePreviewScale = () => {
    if (!page) return;
    const pageWidth = page.offsetWidth;
    const pageHeight = page.offsetHeight;
    if (!pageWidth || !pageHeight) return;
    const availableWidth = Math.max(240, preview.clientWidth - 24);
    const scale = Math.min(1, availableWidth / pageWidth);
    page.style.transform = `translateX(-50%) scale(${scale})`;
    pageFrame.style.height = `${pageHeight * scale}px`;
  };

  const cleanup = () => {
    window.removeEventListener('resize', updatePreviewScale);
    host.remove();
    hostStyle.remove();
    injectedStyles.forEach(style => style.remove());
  };
  closeButton.addEventListener('click', cleanup);
  printButton.addEventListener('click', async () => {
    // Native Android WebView does not reliably implement window.print().
    // Its separate WebView cannot resolve assets served by Capacitor's local
    // server, so embed every document image as a data URL before handing it off.
    const nativePrint = (window as Window & { NativePrint?: { print?: (html: string, baseUrl: string) => void } }).NativePrint;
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
          for (let offset = 0; offset < bytes.length; offset += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
          }
          image.setAttribute('src', 'data:' + (blob.type || 'application/octet-stream') + ';base64,' + btoa(binary));
        }));
        // Keep the native print document self-contained: the secondary Android
        // WebView has no access to the primary Capacitor asset-server handler.
        nativePrint.print(printDocument.documentElement.outerHTML, 'https://localhost/');
      } catch (error) {
        window.alert(error instanceof Error ? error.message : 'آماده‌سازی تصاویر برای چاپ ناموفق بود.');
        printButton.disabled = false;
        printButton.textContent = originalLabel;
      }
      return;
    }
    window.focus();
    window.print();
  });

  document.head.append(hostStyle, ...injectedStyles);
  document.body.appendChild(host);
  updatePreviewScale();
  window.addEventListener('resize', updatePreviewScale);

  const images = Array.from(preview.querySelectorAll('img'));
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
