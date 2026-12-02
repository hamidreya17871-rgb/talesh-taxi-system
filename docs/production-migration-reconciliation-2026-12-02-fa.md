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


## تکمیل بررسی موردی ـ مرحله سوم: فهرست اشیای مفقود

پس از استخراج نام اشیای تعریف‌شده در 29 فایل فاقد تطبیق اسمی و پرس‌وجوی مستقیم از کاتالوگ PostgreSQL، موارد زیر به دست آمد:

### جدول‌ها
از میان جدول‌های مورد انتظار در این مجموعه، 19 جدول در schema اصلی وجود ندارند:
- `citizen_service_surveys`
- `citizen_violation_report_events`
- `daily_information_settings`
- `driver_appointment_events`
- `driver_appointment_slots`
- `driver_appointments`
- `driver_service_request_events`
- `driver_service_requests`
- `inspection_mission_events`
- `inspection_mission_evidence`
- `inspection_missions`
- `line_violation_case_events`
- `organization_announcements`
- `permit_renewal_letters`
- `taxi_line_assignments`
- `taxi_line_stations`
- `taxi_lines`
- `vehicle_assistant_drivers`
- `vehicle_ownership_transfers`

جدول‌های پایه مانند `drivers`، `vehicles`، `licenses`، `documents`، `violations`، `driver_messages` و تعدادی از جدول‌های آرشیو و گزارش در پایگاه داده موجودند. پس از تطبیق کامل ستون‌ها و قیود، وجود جدول به‌تنهایی به معنای آماده بودن قابلیت نیست.

### توابع
30 تابعی که در مهاجرت‌های جدید برای خطوط تاکسی، انتقال مالکیت، راننده کمکی، درخواست‌های راننده، مأموریت بازرسی، پورتال شهروندی، اعتراض و تجدیدنظر، نوبت‌دهی، گزارش عملکرد و ارسال نامه رسمی تعریف شده‌اند، در schema اصلی با همان نام وجود ندارند. این موضوع با غیبت جدول‌های وابسته هم‌راستاست و نشان می‌دهد این قابلیت‌ها هنوز در پایگاه داده اصلی مستقر نشده‌اند.

### نتیجه مهاجرت‌ها
- تعداد فایل‌های مهاجرت شاخه: 87
- ردیف‌های تاریخچه اصلی: 59
- فایل‌های فاقد تطبیق اسمی: 29
- یک مورد دارای اختلاف نام روشن: فایل `20261028074129_create_fleet_management_tables.sql` در تاریخچه با نام `20261028074129_create_fleet_management_tables_secure` و نسخه تاریخچه `20261115090050` دیده می‌شود.
- برای 28 مورد دیگر، صرفاً از روی نام نمی‌توان حکم قطعی اجرا/عدم اجرا صادر کرد؛ با این حال بررسی کاتالوگ نشان می‌دهد بخش قابل توجهی از اشیای جدید آن‌ها غایب است.

### تصمیم فنی ایمن
این 19 جدول و توابع وابسته، نامزدهای واقعیِ استقرارند؛ اما هنوز نباید مستقیماً روی production اجرا شوند. پیش از هر اجرای آزمایشی باید:
1. ترتیب وابستگی مهاجرت‌ها و پیش‌نیازهای جدول‌های موجود مشخص شود.
2. تمام policyها، grantها، storage policyها، triggerها، constraintها و indexهای هر فایل با وضعیت زنده تطبیق داده شوند.
3. مهاجرت‌ها در یک PostgreSQL/Supabase محلیِ موقت و رایگان از ابتدا اجرا شوند؛ سپس snapshot ساختار فعلی production (بدون داده واقعی) برای آزمون ارتقا بازسازی شود.
4. آزمون‌های نقش driver، expert، manager، admin و شهروند ناشناس اجرا شوند؛ به‌ویژه کنترل مالکیت داده و دسترسی فایل‌های خصوصی.

هیچ SQL تغییردهنده‌ای در production اجرا نشده است. این فهرست صرفاً حاصل پرس‌وجوهای خواندنی از کاتالوگ است و به معنای تأیید آماده‌بودن مهاجرت‌ها برای انتشار نیست.


### بررسی تکمیلی مجوز حذف دائمی نامه
تابع `permanently_delete_archived_letter(uuid, uuid)` از نوع `SECURITY DEFINER` است، اما ACL زنده نشان می‌دهد فقط مالک پایگاه داده و `service_role` مجوز اجرا دارند؛ `authenticated` و `anon` امکان اجرای مستقیم ندارند. بنابراین پارامتر actor در این تابع در حال حاضر از مسیر نقش‌های عادی قابل سوءاستفاده مستقیم نیست. با این وجود، در بازنویسی‌های بعدی باید اصل اتصال هویت actor به هویت احراز‌شده حفظ شود و مجوز اجرا به نقش‌های کاربری گسترش نیابد.

### وضعیت CI پس از ثبت این مرحله
پس از ثبت این گزارش، GitHub Actions به‌طور خودکار اجرای CI شماره 1603 را آغاز کرد. نصب وابستگی‌ها، بررسی audit وابستگی‌های production، بررسی نحوی server و news function و نصب Supabase CLI با موفقیت تمام شده‌اند. در آخرین مشاهده، مرحله راه‌اندازی Supabase محلی هنوز در حال اجرا بود؛ نتیجه نهایی این اجرا هنوز تأیید نشده است.
