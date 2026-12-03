import { isSupabaseConfigured, supabase, supabasePublicKey, supabaseUrl } from '@/lib/supabase';

const GENERIC_ERROR = 'عملیات انجام نشد. لطفاً دوباره تلاش کنید.';

export async function callStaffApi<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!isSupabaseConfigured) throw new Error('تنظیمات اتصال سامانه کامل نیست.');
  const anonKey = supabasePublicKey;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token ?? anonKey;

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/manage-staff`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action, ...body }),
    });
  } catch {
    throw new Error('ارتباط با سرور ثبت‌نام برقرار نشد. اتصال اینترنت یا محدودیت شبکه محل کار را بررسی کنید؛ اگر مشکل ادامه داشت، با اینترنت دیگری دوباره تلاش کنید.');
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof result === 'object' && result !== null && 'error' in result && typeof result.error === 'string'
        ? result.error
        : GENERIC_ERROR;
    throw new Error(message);
  }
  if (typeof result !== 'object' || result === null) throw new Error(GENERIC_ERROR);
  return result as T;
}
