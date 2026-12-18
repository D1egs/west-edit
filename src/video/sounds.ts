// Openverse audio search (openly licensed sounds and music).
import type { MediaCredit } from './types';

export interface Sound { id: string; title: string; url: string; duration: number; credit: MediaCredit; tags: string[] }

interface OvResult {
  id: string; title?: string; creator?: string; url: string; duration?: number | null;
  license: string; license_version?: string; license_url?: string; foreign_landing_url?: string; tags?: { name: string }[];
}

export async function searchSounds(q: string, signal?: AbortSignal): Promise<Sound[]> {
  const res = await fetch(`https://api.openverse.org/v1/audio/?q=${encodeURIComponent(q)}&page_size=20`, { signal });
  if (!res.ok) throw new Error(res.status === 429 ? 'Openverse rate limit, try again in a minute' : `Openverse error ${res.status}`);
  const data = (await res.json()) as { results: OvResult[] };
  return data.results.filter((r) => r.url).map((r) => ({
    id: r.id,
    title: r.title || 'Untitled',
    url: r.url,
    duration: (r.duration ?? 0) / 1000,
    tags: (r.tags ?? []).slice(0, 4).map((t) => t.name),
    credit: {
      title: r.title || 'Untitled', creator: r.creator || 'Unknown',
      license: `${r.license.toUpperCase()}${r.license_version ? ' ' + r.license_version : ''}`,
      licenseUrl: r.license_url ?? '', landing: r.foreign_landing_url ?? '',
    },
  }));
}

export const SOUND_MIME = 'application/x-westedit-sound';
export const MEDIA_MIME = 'application/x-westedit-media';
