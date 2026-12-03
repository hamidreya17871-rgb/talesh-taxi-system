import { useState } from 'react';
import { ExternalLink, Newspaper, Radio, Tv } from 'lucide-react';

type Section = 'tv' | 'newspapers' | 'news';

const sections: { id: Section; label: string; icon: typeof Tv }[] = [
  { id: 'tv', label: 'تماشای تلویزیون', icon: Tv },
  { id: 'newspapers', label: 'روزنامه‌ها', icon: Newspaper },
  { id: 'news', label: 'اخبار', icon: Radio },
];

const newspapers = [
  { name: 'ایران', detail: 'روزنامه سراسری ایران', url: 'https://irannewspaper.ir' },
  { name: 'همشهری', detail: 'روزنامه همشهری', url: 'https://www.hamshahrionline.ir' },
  { name: 'اطلاعات', detail: 'روزنامه اطلاعات', url: 'https://www.ettelaat.com' },
  { name: 'کیهان', detail: 'روزنامه کیهان', url: 'https://www.kayhan.ir' },
  { name: 'شرق', detail: 'روزنامه شرق', url: 'https://www.sharghdaily.com' },
  { name: 'اعتماد', detail: 'روزنامه اعتماد', url: 'https://www.etemadonline.com' },
  { name: 'دنیای اقتصاد', detail: 'روزنامه و رسانه اقتصادی', url: 'https://www.donya-e-eqtesad.com' },
  { name: 'جام‌جم', detail: 'روزنامه جام‌جم', url: 'https://jamejamonline.ir' },
  { name: 'مگیران', detail: 'فهرست و مطالب روزنامه‌های کشور', url: 'https://www.magiran.com/newspaperlist' },
];

const newsSources = [
  { name: 'ایرنا', detail: 'خبرگزاری جمهوری اسلامی', url: 'https://www.irna.ir' },
  { name: 'ایسنا', detail: 'خبرگزاری دانشجویان ایران', url: 'https://www.isna.ir' },
  { name: 'مهر', detail: 'خبرگزاری مهر', url: 'https://www.mehrnews.com' },
  { name: 'تسنیم', detail: 'خبرگزاری تسنیم', url: 'https://www.tasnimnews.com/fa' },
  { name: 'فارس', detail: 'خبرگزاری فارس', url: 'https://www.farsnews.ir' },
  { name: 'باشگاه خبرنگاران جوان', detail: 'اخبار و گزارش‌ها', url: 'https://www.yjc.ir' },
  { name: 'خبرآنلاین', detail: 'پایگاه خبری خبرآنلاین', url: 'https://www.khabaronline.ir' },
  { name: 'تابناک', detail: 'پایگاه خبری تابناک', url: 'https://www.tabnak.ir' },
];

export default function EntertainmentPage() {
  const [active, setActive] = useState<Section>('tv');

  return (
    <section dir="rtl" className="flex flex-col gap-5">
      <header className="rounded-2xl border border-brand-100 bg-gradient-to-l from-brand-800 to-brand-600 p-5 text-white shadow-sm">
        <p className="mb-2 text-sm text-brand-100">بخش عمومی سامانه</p>
        <h2 className="text-2xl font-extrabold">سرگرمی</h2>
        <p className="mt-2 text-sm leading-7 text-brand-100">تماشای شبکه‌های تلویزیونی، مطالعه روزنامه‌ها و دنبال‌کردن تازه‌ترین خبرها در یک بخش.</p>
      </header>

      <nav className="flex flex-wrap gap-2 rounded-xl border border-ink-200 bg-white p-2" aria-label="بخش‌های سرگرمی">
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActive(id)}
            aria-pressed={active === id}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-3 text-sm transition ${active === id ? 'bg-brand-700 font-bold text-white' : 'text-ink-700 hover:bg-brand-50'}`}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </nav>

      {active === 'tv' && (
        <section className="panel flex flex-col gap-4">
          <div>
            <h3 className="flex items-center gap-2 font-bold"><Tv size={20} /> پخش زنده شبکه‌های تلویزیونی</h3>
            <p className="mt-1 text-sm leading-7 text-ink-600">برای پخش زنده، یکی از درگاه‌های پخش را باز کنید. این درگاه‌ها پخش‌کننده و فهرست شبکه‌ها را در صفحه خودشان اجرا می‌کنند.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <a className="rounded-xl border border-brand-200 bg-brand-50 p-4 transition hover:border-brand-400" href="https://sepehr.irib.ir/" target="_blank" rel="noopener noreferrer">
              <span className="flex items-center justify-between gap-2 font-bold text-brand-900">سپهر صداوسیما <ExternalLink size={16}/></span>
              <span className="mt-2 block text-sm leading-6 text-ink-700">درگاه پخش زنده شبکه‌های تلویزیونی و رادیویی صداوسیما</span>
            </a>
            <a className="rounded-xl border border-ink-200 bg-white p-4 transition hover:border-brand-300" href="https://telewebion.com/" target="_blank" rel="noopener noreferrer">
              <span className="flex items-center justify-between gap-2 font-bold">تلوبیون <ExternalLink size={16}/></span>
              <span className="mt-2 block text-sm leading-6 text-ink-600">انتخاب شبکه‌های سراسری، استانی و آرشیو برنامه‌ها</span>
            </a>
          </div>
          <p className="text-xs leading-6 text-ink-500">پخش‌کننده بعضی سرویس‌ها اجازه نمایش داخل قاب سایت‌های دیگر را نمی‌دهد؛ به همین دلیل لینک مستقیم در مرورگر باز می‌شود تا محدودیت iframe مانع پخش نشود. فعال‌بودن هر شبکه به دسترس‌پذیری سرویس پخش بستگی دارد.</p>
        </section>
      )}
      {active === 'newspapers' && (
        <section className="flex flex-col gap-3">
          <div>
            <h3 className="font-bold">روزنامه‌ها</h3>
            <p className="mt-1 text-sm text-ink-600">برای مطالعه نسخه آنلاین و مطالب هر روزنامه، آن را انتخاب کنید.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {newspapers.map(item => (
              <a key={item.name} href={item.url} target="_blank" rel="noopener noreferrer" className="panel flex items-center justify-between gap-3 transition hover:-translate-y-0.5 hover:border-brand-300">
                <span className="min-w-0">
                  <span className="block font-bold">{item.name}</span>
                  <span className="mt-1 block text-xs text-ink-600">{item.detail}</span>
                </span>
                <ExternalLink size={17} className="shrink-0 text-brand-700" />
              </a>
            ))}
          </div>
        </section>
      )}

      {active === 'news' && (
        <section className="flex flex-col gap-3">
          <div>
            <h3 className="font-bold">خبرگزاری‌ها و اخبار روز</h3>
            <p className="mt-1 text-sm text-ink-600">با انتخاب هر منبع، تازه‌ترین خبرهای منتشرشده در وب‌سایت آن رسانه باز می‌شود.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {newsSources.map(item => (
              <a key={item.name} href={item.url} target="_blank" rel="noopener noreferrer" className="panel flex items-center justify-between gap-3 transition hover:-translate-y-0.5 hover:border-brand-300">
                <span className="min-w-0">
                  <span className="block font-bold">{item.name}</span>
                  <span className="mt-1 block text-xs text-ink-600">{item.detail}</span>
                </span>
                <ExternalLink size={17} className="shrink-0 text-brand-700" />
              </a>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
