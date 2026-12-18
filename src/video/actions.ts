// Timeline commands used by the toolbar, keyboard and drops.
import type { ClipKind, TrackKind } from './types';
import { makeClip, splitClip, deleteClips, isFree, trackAccepts, clipEnd, uid, projectDuration } from './model';
import { edit, useVideo, select, toast } from './store';
import { rt } from './media';

const st = () => useVideo.getState();

/** Split the selected clips (or every clip under the playhead) at the playhead. */
export function splitAtPlayhead() {
  const { project, sel, time } = st();
  const under = project.clips.filter((c) => time > c.start && time < clipEnd(c));
  const targets = sel.length ? under.filter((c) => sel.includes(c.id)) : under;
  if (!targets.length) return toast('Nothing under the playhead to split');
  edit((p) => { for (const c of targets) splitClip(p, c.id, time); });
}

export function deleteSelected(ripple: boolean) {
  const { sel } = st();
  if (!sel.length) return;
  edit((p) => deleteClips(p, sel, ripple));
  select([]);
}

/** Find the first track of a kind with room at [start, start+dur), adding one if needed. */
function roomOn(kind: ClipKind, start: number, dur: number, prefer?: string) {
  const p = st().project;
  const ok = (id: string) => { const t = p.tracks.find((x) => x.id === id); return t && trackAccepts(t, kind) && isFree(p, id, start, dur, new Set()); };
  if (prefer && ok(prefer)) return prefer;
  const visualOrder = [...p.tracks].reverse(); // lowest video track first
  return (kind === 'audio' ? p.tracks : visualOrder).find((t) => ok(t.id))?.id;
}

export function placeMedia(mediaId: string, start: number, trackId?: string) {
  const p = st().project;
  const m = p.media.find((x) => x.id === mediaId);
  if (!m || !rt(m.id)) return toast('That media is missing; import it again');
  const kind: ClipKind = m.kind === 'image' ? 'image' : m.kind;
  const dur = m.kind === 'image' ? 5 : m.duration;
  let track = roomOn(kind, start, dur, trackId);
  const id = uid();
  edit((d) => {
    if (!track) {
      const tk: TrackKind = kind === 'audio' ? 'audio' : 'video';
      const t = { id: uid(), kind: tk, name: `${tk === 'audio' ? 'Audio' : 'Video'} ${d.tracks.filter((x) => x.kind === tk).length + 1}`, muted: false, hidden: false };
      if (tk === 'audio') d.tracks.push(t); else d.tracks.splice(d.tracks.findIndex((x) => x.kind === 'video'), 0, t);
      track = t.id;
    }
    const c = makeClip(kind, track, start, dur, m);
    c.id = id;
    d.clips.push(c);
  });
  select([id]);
  return id;
}

/** Append at the end of the timeline (double-click in the bin). */
export function appendMedia(mediaId: string) {
  const p = st().project, m = p.media.find((x) => x.id === mediaId);
  if (!m) return;
  const kind = m.kind === 'image' ? 'image' : m.kind;
  const ends = p.clips.filter((c) => (kind === 'audio' ? c.kind === 'audio' : c.kind === 'video' || c.kind === 'image')).map(clipEnd);
  placeMedia(mediaId, ends.length ? Math.max(...ends) : 0);
}

export function addTitle() {
  const { time } = st();
  const track = roomOn('text', time, 4);
  const id = uid();
  edit((d) => {
    let tid = track;
    if (!tid) { const t = { id: uid(), kind: 'text' as const, name: 'Titles', muted: false, hidden: false }; d.tracks.unshift(t); tid = t.id; }
    const c = makeClip('text', tid, time, 4);
    c.id = id; c.transition = undefined;
    d.clips.push(c);
  });
  select([id]);
}

export function addTrack(kind: TrackKind) {
  edit((d) => {
    const n = d.tracks.filter((x) => x.kind === kind).length + 1;
    const t = { id: uid(), kind, name: `${kind === 'audio' ? 'Audio' : kind === 'text' ? 'Titles' : 'Video'} ${n}`, muted: false, hidden: false };
    if (kind === 'audio') d.tracks.push(t);
    else { const i = d.tracks.findIndex((x) => x.kind === kind); d.tracks.splice(i < 0 ? 0 : i, 0, t); }
  });
}

export function removeTrack(id: string) {
  edit((d) => { d.tracks = d.tracks.filter((t) => t.id !== id); d.clips = d.clips.filter((c) => c.track !== id); });
}

export const endOfProject = () => projectDuration(st().project);
