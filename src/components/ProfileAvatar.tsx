import { useCallback, useEffect, useState } from 'react';
import ImageLightbox from '@/components/ImageLightbox';
import { UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toStorageProxyUrl } from '@/lib/storageProxy';

type Props = {
  userId?: string | null;
  name: string;
  size?: number;
  className?: string;
  zoomable?: boolean;
};

export default function ProfileAvatar({ userId, name, size = 40, className = '', zoomable = false }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const closeLightbox = useCallback(() => setLightboxOpen(false), []);

  const loadPhoto = useCallback(async () => {
    if (!userId) {
      setUrl(null);
      return;
    }

    const { data: photo, error: photoError } = await supabase
      .from('profile_photos')
      .select('storage_path, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (photoError || !photo?.storage_path) {
      setUrl(null);
      if (photoError) console.warn('Profile photo metadata could not be loaded:', photoError.message);
      return;
    }

    // Use a short-lived signed URL through the same-origin storage proxy.
    // This keeps the avatar bucket private and avoids direct browser access to
    // the Supabase Storage hostname, which may be unreachable on some networks.
    const { data: signed, error: signedError } = await supabase.storage
      .from('driver-avatars')
      .createSignedUrl(photo.storage_path, 300);

    if (signedError || !signed?.signedUrl) {
      setUrl(null);
      if (signedError) console.warn('Profile photo URL could not be created:', signedError.message);
      return;
    }

    const proxyUrl = toStorageProxyUrl(signed.signedUrl);
    if (!proxyUrl) {
      setUrl(null);
      console.warn('Profile photo URL could not be routed through the storage proxy.');
      return;
    }
    setUrl(proxyUrl);
  }, [userId]);

  useEffect(() => {
    let active = true;
    const refresh = () => { if (active) void loadPhoto(); };
    refresh();
    window.addEventListener('profile-photo-updated', refresh);
    return () => {
      active = false;
      window.removeEventListener('profile-photo-updated', refresh);
      setUrl(previous => {
        if (previous?.startsWith('blob:')) URL.revokeObjectURL(previous);
        return null;
      });
    };
  }, [loadPhoto]);

  const avatar = (
    <span
      className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full border border-brand-100 bg-brand-50 font-bold text-brand-700 ${className}`}
      style={{ width: size, height: size, minWidth: size }}
      title={name}
    >
      {url
        ? <img src={url} alt={`تصویر ${name}`} className="h-full w-full object-cover" />
        : name.trim()
          ? <span className="text-sm">{name.trim().charAt(0)}</span>
          : <UserRound size={Math.max(14, Math.round(size * 0.48))} />}
    </span>
  );

  return (
    <>
      {zoomable && url
        ? <button type="button" onClick={() => setLightboxOpen(true)} className="rounded-full focus:outline-none focus:ring-2 focus:ring-brand-500" title="برای مشاهده تصویر بزرگ‌تر لمس کنید" aria-label={`نمایش بزرگ تصویر ${name}`}>{avatar}</button>
        : avatar}
      {lightboxOpen && url && <ImageLightbox src={url} alt={`تصویر ${name}`} onClose={closeLightbox} />}
    </>
  );
}
