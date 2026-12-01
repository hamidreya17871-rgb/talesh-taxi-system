export const ARCHIVE_BUCKET = 'archive-documents';
export const ARCHIVE_FILE_MAX_BYTES = 20 * 1024 * 1024;

export const ARCHIVE_CATEGORIES = ['driver', 'vehicle', 'ownership_transfer', 'inspection', 'committee', 'other'] as const;
export type ArchiveCategory = (typeof ARCHIVE_CATEGORIES)[number];

export const ARCHIVE_CATEGORY_LABELS: Record<ArchiveCategory, string> = {
  driver: 'مدارک راننده',
  vehicle: 'مدارک خودرو',
  ownership_transfer: 'پرونده انتقال مالکیت',
  inspection: 'بازرسی',
  committee: 'کمیته انضباطی',
  other: 'سایر مدارک',
};

export type ArchiveDocument = {
  id: string;
  category: ArchiveCategory;
  driver_id: string | null;
  vehicle_id: string | null;
  title: string;
  file_path: string;
  file_name: string;
  mime_type: string;
  document_type: ArchiveDocumentType;
  archived_at?: string | null;
  archived_by?: string | null;
  created_at: string;
  drivers: { name: string | null } | null;
  vehicles: { plate: string | null; model: string | null } | null;
};

export const ARCHIVE_DOCUMENT_TYPES = ['incoming_letter','attachment','identity','license','vehicle_card','insurance','ownership_transfer','inspection_report','committee_decision','other'] as const;
export type ArchiveDocumentType = (typeof ARCHIVE_DOCUMENT_TYPES)[number];
export const ARCHIVE_DOCUMENT_TYPE_LABELS: Record<ArchiveDocumentType, string> = {
  incoming_letter: 'نامه وارده', attachment: 'پیوست', identity: 'مدرک هویتی', license: 'پروانه فعالیت',
  vehicle_card: 'مدرک خودرو', insurance: 'بیمه‌نامه', ownership_transfer: 'مدرک انتقال مالکیت',
  inspection_report: 'گزارش بازرسی', committee_decision: 'رأی کمیته', other: 'سایر',
};

const EXTENSION_BY_TYPE: Record<string, string> = {
  'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
};

export function archiveFileExtension(file: File): string | null {
  return EXTENSION_BY_TYPE[file.type] ?? null;
}

export function validateArchiveFile(file: File | undefined): string | null {
  if (!file) return 'لطفاً فایل مدرک را انتخاب کنید.';
  if (!archiveFileExtension(file)) return 'فقط PDF، JPG، PNG، WEBP، Word یا Excel قابل قبول است.';
  if (file.size > ARCHIVE_FILE_MAX_BYTES) return 'حجم فایل نباید بیش از ۲۰ مگابایت باشد.';
  return null;
}
