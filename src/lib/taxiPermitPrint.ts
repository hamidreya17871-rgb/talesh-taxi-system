import { formatPersianDate } from '@/lib/format';
import { openLetterPrintWindow } from '@/lib/letterPage';

const TEMPLATE_URL = '/taxi-permit-template.jpg';

function duration(start: unknown, end: unknown): string {
  if (!start || !end) return '';
  const from = new Date(String(start) + 'T00:00:00');
  const to = new Date(String(end) + 'T00:00:00');
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from) return '';
  let months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  if (to.getDate() < from.getDate()) months -= 1;
  if (months <= 0) return 'کمتر از یک ماه';
  const years = Math.floor(months / 12);
  const remainder = months % 12;
  if (years && remainder) return years.toLocaleString('fa-IR') + ' سال و ' + remainder.toLocaleString('fa-IR') + ' ماه';
  if (years) return years.toLocaleString('fa-IR') + ' سال';
  return months.toLocaleString('fa-IR') + ' ماه';
}

export function printTaxiPermit(row: Record<string, unknown>): boolean {
  if (row.permit_status !== 'approved') return false;
  const driverName = String(row.driver_name || row.owner || '');
  const values = [
    row.number, duration(row.issued_on, row.expires_on),
    row.driver_first_name || driverName.split(' ')[0] || '',
    row.driver_last_name || driverName.split(' ').slice(1).join(' '),
    row.father_name, row.issued_on ? formatPersianDate(String(row.issued_on)) : '',
    row.national_code || row.driver_national_code,
    row.birth_date ? formatPersianDate(String(row.birth_date)) : '',
    row.birth_place, row.vehicle_type, row.taxi_row_no, row.vehicle_plate, row.usage_type, row.mission_location,
  ];
  const escape = (value: unknown) => String(value ?? '—').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
  const photo = row.photo_url ? '<img class="driver-photo" src="' + escape(row.photo_url) + '">' : '';
  const signature = row.approval_signature_data_url ? '<img class="signature" src="' + escape(row.approval_signature_data_url) + '">' : '';
  const html = `<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>پروانه فعالیت تاکسیرانی</title>
<style>@page{size:A4 landscape;margin:0}*{box-sizing:border-box}body{margin:0;font-family:Tahoma,Arial,sans-serif;color:#102d65}.sheet{position:relative;width:297mm;height:210mm;overflow:hidden;background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}.template{position:absolute;inset:0;width:100%;height:100%;object-fit:fill}.issue-label{position:absolute;right:4.7%;top:48.5%;width:11.3%;height:3.5%;display:flex;align-items:center;justify-content:center;background:#fff;color:#123d83;font-size:9pt;font-weight:bold;white-space:nowrap}.values{position:absolute;right:18.5%;top:33%;width:15.2%;display:grid;grid-template-columns:1fr;gap:.4mm}.value{height:6mm;display:flex;align-items:center;justify-content:center;padding:0 1mm;border-radius:2mm;background:#b9d9ef;color:#123d83;font-size:9pt;font-weight:bold;white-space:nowrap;overflow:hidden}.vehicle{top:67.4%;gap:.4mm}.vehicle .value{height:6.5mm}.driver-photo{position:absolute;left:8%;top:25.5%;width:16.7%;height:31.5%;object-fit:cover;object-position:center;border-radius:4mm}.signature{position:absolute;left:30.5%;bottom:14%;width:4.5%;height:5%;object-fit:contain}.stamp-area{position:absolute;left:49.5%;bottom:14%;width:4.5%;height:6%;border:1px dashed #2458ad;border-radius:50%;display:flex;align-items:center;justify-content:center;text-align:center;font-size:8pt;color:#2458ad;background:#ffffff66}.status{position:absolute;right:7%;bottom:3%;font-size:8pt;color:#163e7a}.print-toolbar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:center;gap:12px;padding:12px;background:#fff;box-shadow:0 2px 12px #0002;font-family:Tahoma,Arial,sans-serif}.print-toolbar button{border:0;border-radius:10px;padding:12px 20px;background:#08765e;color:#fff;font-size:15px;font-weight:bold;cursor:pointer}.print-toolbar button:disabled{opacity:.45;cursor:not-allowed}.print-toolbar .close{background:#e8eef2;color:#18324b}.print-help{font-size:12px;color:#46576a;text-align:center;padding:8px 12px;font-family:Tahoma,Arial,sans-serif}.print-ready{font-size:12px;color:#08765e;text-align:center;padding:4px;font-family:Tahoma,Arial,sans-serif}@media print{.print-toolbar,.print-help,.print-ready{display:none!important}body{margin:0}}@media screen{body{background:#e8edf4}.sheet{margin:16px auto;box-shadow:0 8px 28px #0003;max-width:100vw;height:auto;aspect-ratio:297/210}.values{gap:.12vw}.value{height:auto;min-height:0;font-size:.9vw}.vehicle .value{height:auto}.driver-photo{border-radius:1.4vw}.stamp-area{font-size:.8vw}}</style></head><body>
<nav class="print-toolbar"><button id="print" type="button" disabled onclick="window.focus();window.print()">چاپ / ذخیره PDF</button><button class="close" type="button" onclick="window.close()">بستن</button></nav>
<div class="print-help">برای چاپ، پس از بارگذاری کامل قالب، چاپگر یا «ذخیره به‌صورت PDF» را انتخاب کنید.</div><div class="print-ready" id="ready">در حال بارگذاری قالب رسمی…</div>
<main class="sheet"><img id="template" class="template" src="${new URL(TEMPLATE_URL, window.location.origin).toString()}" alt="قالب رسمی پروانه تاکسیرانی تالش"><div class="issue-label">تاریخ صدور :</div><div class="values">${values.slice(0,9).map(value=>'<div class="value">'+escape(value)+'</div>').join('')}</div><div class="values vehicle">${values.slice(9,14).map(value=>'<div class="value">'+escape(value)+'</div>').join('')}</div>${photo}${signature}<div class="stamp-area">محل مهر سازمان</div><div class="status">تأیید و صادر شده</div></main>
<script>const img=document.getElementById('template');img.onload=()=>{document.getElementById('print').disabled=false;document.getElementById('ready').textContent='قالب رسمی آماده چاپ است.'};img.onerror=()=>{document.getElementById('ready').textContent='قالب رسمی بارگذاری نشد؛ از چاپ نسخه ناقص خودداری کنید.'};</script></body></html>`;
  return openLetterPrintWindow(html);
}
