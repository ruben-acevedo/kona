'use strict';
// Profiles: data (loads before app.js). Each profile has its own Chromium session
// (cookies, sign-ins, extensions) and its own settings/history in local storage.

// Built-in avatars: the drawings live in avatars.js (AVATAR_GROUPS, generated). Here they become a single
// list, with each one's group.
const AVATARS = [
  ...AVATAR_GROUPS.flatMap((g) => g.items.map((a) => ({ ...a, group: g.id }))),
];
const DEFAULT_AVATAR = 'pine-glasses';
// each drawing becomes an isolated image (the gradients of two identical avatars on screen don't mix)
const avatarSrc = (a) => (a.src ||= `data:image/svg+xml,${encodeURIComponent(a.svg)}`);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Avatar HTML: uploaded photo or built-in drawing. */
function avatarHtml(avatar, name = '', cls = '') {
  if (avatar?.type === 'image' && avatar.data) {
    return `<span class="avatar ${cls}"><img src="${esc(avatar.data)}" alt="" draggable="false" /></span>`;
  }
  // the old avatars (Star, Mountain, the initial…) no longer exist: they become the pineapple with glasses
  const a = AVATARS.find((x) => x.id === avatar?.id) || AVATARS.find((x) => x.id === DEFAULT_AVATAR);
  return `<span class="avatar art ${cls}"><img src="${avatarSrc(a)}" alt="" draggable="false" /></span>`;
}

const PROFILES = {
  KEY: 'kona:profiles',
  data: null,

  load() {
    try {
      const d = JSON.parse(localStorage.getItem(this.KEY));
      if (d?.list?.length) { this.data = d; return; }
    } catch { /* recria abaixo */ }
    // First use: a profile with the original session (keeps existing sign-ins and extensions). "setup":
    // at startup "Create your profile" (name and avatar) appears for the person to make theirs.
    this.data = { current: 'default', setup: true, list: [{ id: 'default', name: tl('Personal'), avatar: { type: 'preset', id: DEFAULT_AVATAR }, partition: 'persist:kona' }] };
    this.save();
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); return true; } catch { return false; }
  },
  get list() { return this.data.list; },
  // This window's profile (O7: each window has its own). "data.current" is only the last one used, which decides
  // the profile of Kona's next startup; a window opened for another profile comes with ?partition=.
  win: null,
  get current() { return this.win || this.data.current; },
  currentProfile() { return this.byId(this.current) || this.data.list[0]; },
  byId(id) { return this.data.list.find((p) => p.id === id); },

  // photo: the profile's only uploaded photo (kept even with a built-in avatar chosen;
  // uploading another replaces it). avatar: what shows (built-in or the photo).
  create({ name, avatar, photo = null }) {
    const id = (Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toLowerCase();
    const p = { id, name, avatar, photo, partition: `persist:kona-${id}` };
    this.data.list.push(p);
    if (!this.save()) { this.data.list.pop(); return null; }
    return p;
  },
  update(id, patch) {
    const p = this.byId(id);
    const before = { ...p };
    Object.assign(p, patch);
    if (!this.save()) { Object.assign(p, before); return false; }
    return true;
  },
  remove(id) {
    this.data.list = this.data.list.filter((p) => p.id !== id);
    // everything the UI keeps for the profile: kona:<kind>:<id> (settings, history, favorites, downloads…)
    const mine = new RegExp(`^kona:[^:]+:${id.replace(/[^a-z0-9-]/gi, '')}$`);
    for (const k of Object.keys(localStorage)) if (mine.test(k)) localStorage.removeItem(k);
    this.save();
  },
  setCurrent(id) { this.win = id; this.data.current = id; this.save(); },
  get needsSetup() { return !!this.data.setup; },
  finishSetup() { delete this.data.setup; this.save(); },
};

/** Local storage key for a kind of data of the current profile. */
const profileKey = (kind) => `kona:${kind}:${PROFILES.current}`;

PROFILES.load();
{
  const part = new URLSearchParams(location.search).get('partition');
  const p = part && PROFILES.list.find((x) => x.partition === part);
  PROFILES.win = (p || PROFILES.currentProfile()).id;
}
