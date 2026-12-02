# گزارش تطبیق مهاجرت‌های پایگاه داده اصلی تاکسیرانی تالش
تاریخ بررسی: 2026-12-02

## دامنه و روش
این بررسی فقط‌خواندنی روی پروژه Supabase با شناسه `xrhzsafezpwdztjytkob` و شاخه GitHub با نام `feature/taxi-permit-fixes-20261202` انجام شد. هیچ دستور DDL/DML، مهاجرت، حذف، درج یا به‌روزرسانی روی پایگاه داده اصلی اجرا نشد.

## یافته‌های تاریخچه مهاجرت
- تعداد فایل‌های مهاجرت در شاخه: 87
- تعداد رکوردهای تاریخچه Supabase: 59
- 58 فایل با نام مهاجرت ثبت‌شده (پس از حذف پیشوند زمانی) تطبیق دارند.
- 29 فایل در تطبیق نام دقیق، رکورد متناظر ندارند؛ این عدد به‌تنهایی اثبات نمی‌کند که همه آن‌ها اجرا نشده‌اند.
- یک رکورد تاریخی Supabase با نام `20261028074129_create_fleet_management_tables_secure` به فایل فعلی `20261028074129_create_fleet_management_tables.sql` نزدیک است و باید به‌عنوان اختلاف نام/نسخه بررسی شود، نه مهاجرت قطعاً اجرا‌نشده.
- 28 فایل دیگر نیز نیازمند تطبیق موردی با ساختار واقعی، توابع، سیاست‌های RLS، triggerها، constraintها و indexهای پایگاه داده هستند.

## اختلاف‌های ساختاری تأییدشده
در طرح عمومی پایگاه داده، 13 جدول زیر وجود ندارند:
- `permit_renewal_letters`
- `organization_announcements`
- `taxi_lines`
- `taxi_line_assignments`
- `vehicle_ownership_transfers`
- `vehicle_assistant_driver_history`
- `driver_service_requests`
- `inspection_missions`
- `inspection_mission_evidence`
- `driver_appointments`
- `driver_appointment_slots`
- `citizen_service_surveys`
- `daily_information_settings`

در جدول `licenses`، ستون‌های موردنیاز گردش رسمی پروانه که هنوز وجود ندارند:
`permit_status`, `driver_first_name`, `driver_last_name`, `identity_number`, `driver_national_code`, `father_name`, `birth_date`, `birth_place`, `vehicle_id`, `vehicle_type`, `taxi_row_no`, `vehicle_plate`, `usage_type`, `mission_location`, `issued_by`, `submitted_at`, `rejection_reason`, `rejected_by`, `rejected_at`, `void_reason`, `voided_by`, `voided_at`, `replaces_license_id`, `workflow_history`, `approved_by`, `approved_at`, `approval_signature_data_url`.

در جدول `driver_messages`، ستون‌های نامه رسمی اختصاصی راننده وجود ندارند:
`message_type`, `letter_id`, `letter_no`, `letter_subject`, `letter_date`, `letter_body`, `attachments`.

## نکات امنیتی و سلامت
- بررسی Health Advisor در زمان بررسی موردی گزارش نکرد.
- Security Advisor چهار تابع `SECURITY DEFINER` قابل اجرا برای نقش `authenticated` را علامت‌گذاری کرد: `create_letter_referral`, `current_app_role`, `current_driver_id`, `submit_violation_objection`. باید بدنه، کنترل دسترسی و نیاز واقعی به دسترسی RPC آن‌ها بازبینی شود؛ این هشدار به‌تنهایی اثبات آسیب‌پذیری نیست.
- محافظت گذرواژه‌های افشاشده در تنظیمات Auth غیرفعال گزارش شد؛ فعال‌سازی آن نیازمند تصمیم مدیر پروژه و بررسی اثر بر ورود کاربران است.
- Advisor عملکرد، هشدارهایی درباره سیاست‌های RLS چندگانه و برخی indexهای استفاده‌نشده گزارش کرد؛ حذف indexها در این مرحله توصیه نمی‌شود.

## برنامه پیشنهادی ایمن
1. تهیه backup قابل‌بازیابی از پروژه اصلی و تأیید امکان restore، پیش از هر تغییر.
2. ایجاد محیط staging هم‌نسخه با schema و تاریخچه واقعی production؛ تست صرفاً روی دیتابیس خالی، برای اثبات ایمنی upgrade کافی نیست.
3. تطبیق تک‌به‌تک 29 مورد نامتطابق با ساختار زنده: ابتدا نام‌ها و اشیای موجود، سپس ستون‌ها، constraintها، indexها، triggerها، functionها، policyها و grants.
4. تفکیک مهاجرت‌ها به سه دسته: «قبلاً با نام دیگر/ساختار معادل اجرا شده»، «واقعاً مفقود»، و «نیازمند اصلاح یا بازنویسی idempotent». فقط دسته دوم و نسخه اصلاح‌شده دسته سوم وارد برنامه اجرا شوند.
5. اجرای مرحله‌ای در staging، سپس آزمون regression و آزمون دسترسی نقش‌ها؛ پس از موفقیت، تهیه برنامه انتشار و rollback.
6. اجرای production فقط پس از تأیید صریح مالک سامانه. تا آن زمان صدور/تأیید رسمی پروانه و ارسال نامه رسمی راننده وابسته به migration باید غیرفعال بماند.

## وضعیت نهایی
هیچ migration روی production اجرا نشده، هیچ داده واقعی تغییر نکرده، هیچ merge انجام نشده و Cloudflare production deploy انجام نشده است. این گزارش فقط در شاخه آزمایشی ثبت می‌شود.


## تکمیل بررسی موردی ـ مرحله دوم (فقط‌خواندنی)

در بررسی مستقیم کاتالوگ پایگاه داده اصلی، چند مورد از فایل‌های فاقد تطبیق اسمی، از نظر اشیای اصلی با وضعیت زنده تطبیق داده شدند:

| فایل/موضوع | شاهد در پایگاه داده اصلی | نتیجه فعلی |
|---|---|---|
| `20261028074129_create_fleet_management_tables.sql` | رکورد تاریخچه با نام `20261028074129_create_fleet_management_tables_secure` وجود دارد | اختلاف نام؛ اجرای مجدد ممنوع تا بررسی کامل محتوا |
| `20261117110000_add_letter_attachments.sql` | جدول `letter_attachments` و ستون‌های مورد انتظار، به‌علاوه `document_type` وجود دارند | قابلیت ضمیمه قبلاً در schema حاضر است؛ اجرای مجدد لازم نیست |
| `20261117220000_add_system_admin_role.sql` | قید نقش‌های `profiles` شامل `admin` است | تغییر نقش مدیر سیستم قبلاً در schema اعمال شده است |
| `20261117200000_permanent_delete_archived_letters.sql` و `20261117223000_admin_permanent_delete_letters.sql` | RPC حذف دائمی موجود است؛ کلید خارجی رویداد گردش نامه با `ON DELETE SET NULL` و قید audit شامل `permanently_deleted` است؛ تعریف RPC نقش‌های `manager` و `admin` را می‌پذیرد | اجزای اصلی این تغییرات حاضرند؛ برای اعلام تطبیق کامل باید همه triggerها و توابع جانبی نیز تطبیق داده شوند |

### کنترل امنیتی توابع علامت‌گذاری‌شده

بدنه چهار تابعی که Advisor قبلاً علامت زده بود مستقیماً خوانده شد:
- هر چهار تابع `search_path` خالی و ثابت دارند.
- مجوز اجرا در ACL مشاهده‌شده برای `authenticated` و مالک پایگاه داده ثبت شده و دسترسی `PUBLIC` یا `anon` در ACL مشاهده نشد.
- `create_letter_referral` هویت کاربر، نقش فعال/تأییدشده، عدم عضویت در کمیته و اعتبار گیرنده را کنترل می‌کند.
- `current_driver_id` فقط شناسه راننده فعال و تأییدشده متعلق به کاربر جاری را برمی‌گرداند.
- `submit_violation_objection` مالکیت تخلف را از طریق `current_driver_id()` محدود می‌کند.
- `current_app_role` نقش کاربر جاری را از جدول پروفایل فعال و تأییدشده می‌خواند.

بنابراین هشدار Advisor به‌تنهایی نشانه آسیب‌پذیری اثبات‌شده نیست؛ با این حال بازبینی آزمون‌محور مجوزها و مسیرهای فراخوانی پیش از هر انتشار همچنان لازم است.

### مواردی که همچنان قطعی و مسدودکننده‌اند

- 13 جدول فهرست‌شده در بخش اختلاف‌های ساختاری همچنان در schema اصلی وجود ندارند.
- ستون‌های گردش پروانه در `licenses` وجود ندارند.
- ستون‌های نامه رسمی راننده در `driver_messages` وجود ندارند.
- وجود اجزای اصلی در چند مهاجرت نامنطبق، به معنای تأیید کل فایل یا مجاز بودن اجرای مجدد آن نیست.

این مرحله نیز فقط‌خواندنی بود؛ هیچ migration، تغییر داده، تغییر مجوز، merge یا انتشار production انجام نشد.
