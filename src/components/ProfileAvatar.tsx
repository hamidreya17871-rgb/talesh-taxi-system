import { useEffect, useState } from 'react';
import { UserRound } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Props = {
  userId?: string | null;
  name: string;
  size?: number;
  className?: string;
};

export default function ProfileAvatar({ userId, name, size = 40, className = '' }: Props) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    if (!userId) return () => { active = false; };
    void (async () => {
      const { data, error } = await supabase.from('profile_photos')
        .select('storage_path').eq('user_id', userId).maybeSingle();
      if (!active || error || !data?.storage_path) return;
      const { data: signed, error: signedError } = await supabase.storage
        .from('driver-avatars').createSignedUrl(data.storage_path, 3600);
      if (active && !signedError) setUrl(signed.signedUrl);
    })();
    return () => { active = false; };
  }, [userId]);

  return (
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
}
