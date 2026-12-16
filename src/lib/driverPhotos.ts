import { supabase } from '@/lib/supabase';

export const DRIVER_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

export function validateDriverPhoto(file: File | null): string | null {
  if (!file) return null;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'عکس باید JPG، PNG یا WebP باشد.';
  if (file.size > DRIVER_PHOTO_MAX_BYTES) return 'حجم عکس نباید بیشتر از ۵ مگابایت باشد.';
  return null;
}

export async function uploadDriverPhoto(driverId: string, file: File): Promise<void> {
  const validationError = validateDriverPhoto(file);
  if (validationError) throw new Error(validationError);

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) throw new Error('برای بارگذاری عکس، ورود معتبر لازم است.');

  const { data: previous, error: previousError } = await supabase
    .from('driver_photos')
    .select('storage_path')
    .eq('driver_id', driverId)
    .maybeSingle();
  if (previousError) throw previousError;

  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${driverId}/${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage.from('driver-avatars').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { error: saveError } = await supabase.from('driver_photos').upsert({
    driver_id: driverId,
    storage_path: path,
    uploaded_by: authData.user.id,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'driver_id' });

  if (saveError) {
    await supabase.storage.from('driver-avatars').remove([path]);
    throw saveError;
  }

  if (typeof window !== 'undefined') window.dispatchEvent(new Event('driver-photo-updated'));

  if (previous?.storage_path && previous.storage_path !== path) {
    const { error: removeError } = await supabase.storage.from('driver-avatars').remove([previous.storage_path]);
    if (removeError) console.warn('Previous driver photo could not be removed:', removeError.message);
  }
}
