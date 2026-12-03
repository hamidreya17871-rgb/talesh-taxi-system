import { useEffect, useState } from 'react';
import { MapPin, MessageSquare, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Station = { id: string; line_name: string; name: string; address: string | null; description: string | null; display_order: number };
export default function CitizenPortal() {
  const [stations,setStations]=useState<Station[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  async function load() {
    setLoading(true); setError(false);
    const {data,error:loadError}=await supabase.from('citizen_taxi_stations').select('id,line_name,name,address,description,display_order').eq('is_active',true).order('display_order');
    if(loadError) setError(true); else setStations((data??[]) as Station[]);
    setLoading(false);
  }
  useEffect(()=>{void load();},[]);
  const grouped=stations.reduce<Record<string,Station[]>>((acc,station)=>{(acc[station.line_name||'سایر خطوط']??=[]).push(station);return acc;},{});
  return <main dir="rtl" className="min-h-screen bg-ink-100 px-4 py-6"><div className="mx-auto max-w-3xl flex flex-col gap-4">
    <header className="panel flex items-center gap-3"><img src="/talesh-taxi-logo.webp" alt="نشان تاکسیرانی تالش" className="h-16 w-16 object-contain"/><div><h1 className="text-xl font-extrabold">بخش شهروندان</h1><p className="mt-1 text-sm text-ink-600">اطلاعات عمومی خطوط و ایستگاه‌های تاکسی تالش</p></div></header>
    <div className="panel flex items-center justify-between gap-3"><div><h2 className="font-bold">خطوط و ایستگاه‌ها</h2><p className="mt-1 text-xs text-ink-600">این بخش فقط برای مشاهده اطلاعات عمومی است.</p></div><button type="button" className="btn btn-secondary" onClick={()=>void load()}><RefreshCw size={15}/>بروزرسانی</button></div>
    {loading?<p className="panel text-center">در حال دریافت اطلاعات…</p>:error?<p className="panel text-sm text-red-700">دریافت اطلاعات ممکن نشد. دوباره تلاش کنید.</p>:Object.entries(grouped).map(([line,items])=><section key={line} className="panel"><h3 className="mb-3 font-bold">{line}</h3><div className="grid gap-2 sm:grid-cols-2">{items.map(station=><article key={station.id} className="rounded-xl border border-ink-100 p-3"><p className="flex items-center gap-2 font-semibold"><MapPin size={16} className="text-brand-700"/>{station.name}</p>{station.address&&<p className="mt-1 text-sm text-ink-600">{station.address}</p>}{station.description&&<p className="mt-1 text-xs text-ink-500">{station.description}</p>}</article>)}</div></section>)}
    {!loading&&!error&&stations.length===0&&<p className="panel text-sm text-ink-600">هنوز اطلاعات ایستگاهی برای نمایش ثبت نشده است.</p>}
    <a href="/report.html" className="btn flex items-center justify-center gap-2"><MessageSquare size={17}/>ثبت گزارش یا شکایت شهروندی</a>
    <p className="text-center text-xs text-ink-500">سازمان تاکسیرانی شهرداری تالش</p>
  </div></main>;
}
