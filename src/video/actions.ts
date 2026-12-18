// Timeline commands used by the toolbar, keyboard, context menu and drops.
import type { Clip, ClipKind, Project, TrackKind, TransitionType } from './types';
import { makeClip, splitClip, deleteClips, isFree, trackAccepts, clipEnd, uid, projectDuration, duplicateClip, mainTrackId, setSpeed, EPS, clamp } from './model';
import { edit, useVideo, select, toast } from './store';
import { rt } from './media';
import { TEXT_PRESETS, FILTERS, EFFECTS, applyFilter } from './presets';

const st = () => useVideo.getState();
const locked = (p: Project, trackId: string) => !!p.tracks.find((t) => t.id === trackId)?.locked;
/** Selected clip ids that are not on a locked track. */
const editable = () => { const { project, sel } = st(); return sel.filter((id) => { const c = project.clips.find((x) => x.id === id); return c && !locked(project, c.track); }); };

/** Split the selected clips (or every clip under the playhead) at the playhead. */
export function splitAtPlayhead() {
  const { project, sel, time } = st();
  const under = project.clips.filter((c) => time > c.start + EPS && time < clipEnd(c) - EPS && !locked(project, c.track));
  const targets = sel.length ? under.filter((c) => sel.includes(c.id)) : under;
  if (!targets.length) return toast('Nothing under the playhead to split');
  edit((p) => { for (const c of targets) splitClip(p, c.id, time); });
}

export function deleteSelected(ripple: boolean) {
  const ids = editable();
  if (!ids.length) return;
  edit((p) => deleteClips(p, ids, ripple));
  select([]);
}

export function duplicateSelected() {
  const ids = editable();
  if (!ids.length) return;
  const made: string[] = [];
  edit((p) => { for (const id of ids) { const d = duplicateClip(p, id); if (d) made.push(d.id); } });
  select(made);
}

/** Trim the selected clip's start or end to the playhead (keeps source sync). */
export function trimToPlayhead(side: 'start' | 'end') {
  const { project, time } = st();
  const ids = editable().filter((id) => { const c = project.clips.find((x) => x.id === id)!; return time > c.start + EPS && time < clipEnd(c) - EPS; });
  if (!ids.length) return toast('Put the playhead inside the selected clip');
  edit((p) => {
    for (const id of ids) {
      const c = p.clips.find((x) => x.id === id)!;
      if (side === 'end') c.dur = time - c.start;
      else { const d = time - c.start; c.in += d * c.speed; c.start = time; c.dur -= d; c.transition = undefined; }
    }
  });
}

export function setClipSpeed(id: string, speed: number) {
  edit((p) => {
    const c = p.clips.find((x) => x.id === id);
    if (!c) return;
    const m = p.media.find((x) => x.id === c.mediaId);
    const oldEnd = clipEnd(c);
    setSpeed(c, speed);
    if (m && m.duration) c.dur = Math.min(c.dur, (m.duration - c.in) / c.speed);
    const next = p.clips.filter((o) => o.track === c.track && o.id !== c.id && o.start >= oldEnd - EPS).sort((a, b) => a.start - b.start)[0];
    if (next && c.track !== mainTrackId(p)) c.dur = Math.min(c.dur, next.start - c.start);
    else if (next) { const shift = clipEnd(c) - oldEnd; for (const o of p.clips) if (o.track === c.track && o.start >= oldEnd - EPS && o.id !== c.id) o.start += shift; }
  });
}

/** Move a video clip's sound onto its own audio clip and silence the video. */
export function detachAudio(id: string) {
  const p0 = st().project;
  const c = p0.clips.find((x) => x.id === id);
  if (!c || c.kind !== 'video') return;
  if (!rt(c.mediaId)?.audio) return toast('This clip has no audio');
  if (c.volume <= 0) return toast('Audio already detached');
  let track = roomOn('audio', c.start, c.dur);
  const aid = uid();
  edit((d) => {
    if (!track) { const t = { id: uid(), kind: 'audio' as const, name: `Audio ${d.tracks.filter((x) => x.kind === 'audio').length + 1}`, muted: false, hidden: false }; d.tracks.push(t); track = t.id; }
    const v = d.clips.find((x) => x.id === id)!;
    const a: Clip = { ...makeClip('audio', track, v.start, v.dur), id: aid, mediaId: v.mediaId, in: v.in, speed: v.speed, volume: v.volume, fadeIn: v.fadeIn, fadeOut: v.fadeOut };
    v.volume = 0; v.fadeIn = 0; v.fadeOut = 0;
    d.clips.push(a);
  });
  select([aid]);
  toast('Audio detached');
}

/** Find the first unlocked track of a kind with room at [start, start+dur). */
function roomOn(kind: ClipKind, start: number, dur: number, prefer?: string) {
  const p = st().project;
  const ok = (id: string) => { const t = p.tracks.find((x) => x.id === id); return t && !t.locked && trackAccepts(t, kind) && isFree(p, id, start, dur, new Set()); };
  if (prefer && ok(prefer)) return prefer;
  const visualOrder = [...p.tracks].reverse(); // lowest video track first
  return (kind === 'audio' ? p.tracks : visualOrder).find((t) => ok(t.id))?.id;
}

export function placeMedia(mediaId: string, start: number, trackId?: string) {
  const { project: p, magnet } = st();
  const m = p.media.find((x) => x.id === mediaId);
  if (!m || !rt(m.id)) return toast('That media is missing; import it again');
  const kind: ClipKind = m.kind === 'image' ? 'image' : m.kind;
  const dur = m.kind === 'image' ? 5 : m.duration;
  const main = mainTrackId(p);
  const pref = trackId ? p.tracks.find((t) => t.id === trackId) : undefined;
  if (pref?.locked) return toast(`${pref.name} is locked`);
  // with the magnet on, the main track takes media at the drop point and closes up
  let track = magnet && trackId && trackId === main && kind !== 'audio' ? main : roomOn(kind, start, dur, trackId);
  if (magnet && track === main) {
    // insert at the nearest clip edge rather than inside a clip
    const hit = p.clips.find((c) => c.track === main && start > c.start && start < clipEnd(c));
    if (hit) start = start - hit.start < hit.dur / 2 ? hit.start - EPS : clipEnd(hit);
  }
  const id = uid();
  edit((d) => {
    if (!track) {
      const tk: TrackKind = kind === 'audio' ? 'audio' : 'video';
      const t = { id: uid(), kind: tk, name: `${tk === 'audio' ? 'Audio' : 'Video'} ${d.tracks.filter((x) => x.kind === tk).length + 1}`, muted: false, hidden: false };
      if (tk === 'audio') d.tracks.push(t); else d.tracks.splice(d.tracks.findIndex((x) => x.kind === 'video'), 0, t);
      track = t.id;
    }
    if (magnet && track === main) for (const o of d.clips) if (o.track === main && o.start >= start - EPS) o.start += dur;
    const c = makeClip(kind, track, Math.max(0, start), dur, m);
    c.id = id;
    d.clips.push(c);
  });
  select([id]);
  return id;
}

/** Append at the end of the timeline (double-click / + in the asset panel). */
export function appendMedia(mediaId: string) {
  const p = st().project, m = p.media.find((x) => x.id === mediaId);
  if (!m) return;
  if (m.kind === 'audio') { placeMedia(mediaId, st().time); return; }
  const main = mainTrackId(p);
  const ends = p.clips.filter((c) => c.track === main).map(clipEnd);
  placeMedia(mediaId, ends.length ? Math.max(...ends) : 0, main);
}

/** Add a title from a text preset at a time (playhead by default). */
export function addText(presetId = 'title', at?: number, trackId?: string) {
  const pr = TEXT_PRESETS.find((x) => x.id === presetId) ?? TEXT_PRESETS[0];
  const time = at ?? st().time;
  const track = roomOn('text', time, pr.dur, trackId);
  const id = uid();
  edit((d) => {
    let tid = track;
    if (!tid) { const t = { id: uid(), kind: 'text' as const, name: `Text ${d.tracks.filter((x) => x.kind === 'text').length + 1}`, muted: false, hidden: false }; d.tracks.unshift(t); tid = t.id; }
    const c = makeClip('text', tid, time, pr.dur);
    c.id = id; c.y = pr.y;
    c.text = { ...c.text!, ...pr.style };
    d.clips.push(c);
  });
  select([id]);
}
export const addTitle = () => addText('title');

const visualSel = (p: Project) => editable().map((id) => p.clips.find((c) => c.id === id)!).filter((c) => c.kind === 'video' || c.kind === 'image');

export function applyTransitionTo(ids: string[], type: TransitionType | 'none') {
  if (!ids.length) return toast('Select a clip on the timeline first');
  edit((p) => {
    for (const id of ids) {
      const c = p.clips.find((x) => x.id === id);
      if (!c || c.kind === 'audio') continue;
      c.transition = type === 'none' ? undefined : { type, dur: c.transition?.dur ?? clamp(Math.min(0.75, c.dur / 2), 0.1, 3) };
    }
  });
}
export const applyTransition = (type: TransitionType | 'none') => applyTransitionTo(editable(), type);

export function applyFilterTo(ids: string[], filterId: string) {
  const f = FILTERS.find((x) => x.id === filterId);
  const p = st().project;
  const cs = ids.map((id) => p.clips.find((c) => c.id === id)).filter((c) => c && (c.kind === 'video' || c.kind === 'image'));
  if (!f || !cs.length) return toast('Select a video or image clip first');
  edit((d) => { for (const c of cs) applyFilter(d.clips.find((x) => x.id === c!.id)!, f); });
  toast(`${f.label} applied`);
}
export const applyFilterSel = (filterId: string) => applyFilterTo(editable(), filterId);

export function applyEffectTo(ids: string[], effectId: string) {
  const fx = EFFECTS.find((x) => x.id === effectId);
  const p = st().project;
  const cs = ids.map((id) => p.clips.find((c) => c.id === id)).filter((c) => c && c.kind !== 'audio');
  if (!fx || !cs.length) return toast('Select a visual clip first');
  edit((d) => { for (const c of cs) fx.apply(d.clips.find((x) => x.id === c!.id)!, d.fps); });
  toast(`${fx.label} applied`);
}
export const applyEffectSel = (effectId: string) => applyEffectTo(editable(), effectId);
export const hasVisualSelection = () => visualSel(st().project).length > 0;

export function addTrack(kind: TrackKind) {
  edit((d) => {
    const n = d.tracks.filter((x) => x.kind === kind).length + 1;
    const t = { id: uid(), kind, name: `${kind === 'audio' ? 'Audio' : kind === 'text' ? 'Text' : 'Video'} ${n}`, muted: false, hidden: false };
    if (kind === 'audio') d.tracks.push(t);
    else { const i = d.tracks.findIndex((x) => x.kind === kind); d.tracks.splice(i < 0 ? 0 : i, 0, t); }
  });
}

export function removeTrack(id: string) {
  edit((d) => { d.tracks = d.tracks.filter((t) => t.id !== id); d.clips = d.clips.filter((c) => c.track !== id); });
}

export function toggleTrack(id: string, key: 'muted' | 'hidden' | 'locked') {
  edit((d) => { const t = d.tracks.find((x) => x.id === id); if (t) t[key] = !t[key]; });
  if (key === 'locked') { const p = st().project; select(st().sel.filter((s) => p.clips.find((c) => c.id === s)?.track !== id)); }
}

export function selectAll() { const p = st().project; select(p.clips.filter((c) => !locked(p, c.track)).map((c) => c.id)); }

export const endOfProject = () => projectDuration(st().project);
