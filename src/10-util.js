/* ===== Basics: Preact handles, dates, icons, Markdown ===== */
const { h, html, render, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } = window.htmPreact;

const pad2 = n => String(n).padStart(2, '0');
const nowDate = () => (window.__YK_NOW__ ? new Date(window.__YK_NOW__) : new Date());
const ymd = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const fromYmd = s => { const a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2], 12); };
const todayYmd = () => ymd(nowDate());
const nowHM = () => { const d = nowDate(); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const nowIso = () => nowDate().toISOString();
const addDays = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((fromYmd(a) - fromYmd(b)) / 86400000);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WDN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WD3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const cx = (...a) => a.filter(Boolean).join(' ');
const stop = e => e.stopPropagation();
const isPhone = () => window.matchMedia('(max-width:750px)').matches;
const isTouch = () => window.matchMedia('(pointer:coarse)').matches;     // fingers, not a mouse: putting the cursor into a text field would raise the on-screen keyboard
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const ls = {
  get(k, d) { try { const v = localStorage.getItem('yk.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('yk.' + k, JSON.stringify(v)); } catch (e) { /* storage can be blocked */ } },
};

const COLORS = { berry_red: '#b8255f', red: '#dc4c3e', orange: '#c77100', yellow: '#b29104', olive_green: '#949c31', lime_green: '#65a33a', green: '#369307', mint_green: '#42a393', teal: '#148fad', sky_blue: '#319dc0', light_blue: '#6988a4', blue: '#4180ff', grape: '#692ec2', violet: '#ca3fee', lavender: '#a4698c', magenta: '#e05095', salmon: '#c9766f', charcoal: '#808080', grey: '#999999', taupe: '#8f7a69' };
const COLOR_NAMES = { berry_red: 'Berry red', red: 'Red', orange: 'Orange', yellow: 'Yellow', olive_green: 'Olive green', lime_green: 'Lime green', green: 'Green', mint_green: 'Mint green', teal: 'Teal', sky_blue: 'Sky blue', light_blue: 'Light blue', blue: 'Blue', grape: 'Grape', violet: 'Violet', lavender: 'Lavender', magenta: 'Magenta', salmon: 'Salmon', charcoal: 'Charcoal', grey: 'Grey', taupe: 'Taupe' };
const colorOf = c => COLORS[c] || COLORS.charcoal;

/* ---- icons (24px grid, drawn for this app) ---- */
const ICONS = {
  plus: '<path d="M12 5.5v13M5.5 12h13" stroke-width="1.8"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m15.5 15.5 4 4"/>',
  inbox: '<path d="M4.5 13.5 6.6 6.4a1 1 0 0 1 1-.7h8.8a1 1 0 0 1 1 .7l2.1 7.1V17a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 17z"/><path d="M4.5 13.5H9a3 3 0 0 0 6 0h4.5"/>',
  upcoming: '<rect x="4.5" y="5.5" width="15" height="14" rx="2"/><path d="M4.5 9.5h15M8.5 3.5v3M15.5 3.5v3"/><path d="M8.5 13h.01M12 13h.01M15.5 13h.01M8.5 16.2h.01M12 16.2h.01" stroke-width="2"/>',
  filters: '<rect x="4.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="4.5" width="6" height="6" rx="1.5"/><rect x="4.5" y="13.5" width="6" height="6" rx="1.5"/><rect x="13.5" y="13.5" width="6" height="6" rx="1.5"/>',
  matrix: '<rect x="4.5" y="4.5" width="6.5" height="6.5" rx="1.5" fill="currentColor"/><rect x="13" y="4.5" width="6.5" height="6.5" rx="1.5"/><rect x="4.5" y="13" width="6.5" height="6.5" rx="1.5"/><rect x="13" y="13" width="6.5" height="6.5" rx="1.5"/>',
  done: '<circle cx="12" cy="12" r="7.5"/><path d="m8.6 12.2 2.3 2.3 4.5-4.8"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5" stroke-width="2.4"/>',
  down: '<path d="m7 10 5 5 5-5"/>', right: '<path d="m10 7 5 5-5 5"/>', left: '<path d="m14 7-5 5 5 5"/>', up: '<path d="m7 14 5-5 5 5"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.6"/>',
  side: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M10 5v14"/>',
  menu: '<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
  bell: '<path d="M7 10a5 5 0 0 1 10 0c0 4 1.5 5 1.5 6h-13C5.5 15 7 14 7 10z"/><path d="M10 18.5a2 2 0 0 0 4 0"/>',
  cal: '<rect x="4.5" y="5.5" width="15" height="14" rx="2"/><path d="M4.5 9.5h15M8.5 3.5v3M15.5 3.5v3"/>',
  flag: '<path d="M6 20V5.5s1.5-1 4-1 4 1.6 6 1.6 2.5-.6 2.5-.6v8s-.8.6-2.5.6-3.5-1.6-6-1.6-4 1-4 1"/>',
  flagf: '<path d="M6 20V5.5s1.5-1 4-1 4 1.6 6 1.6 2.5-.6 2.5-.6v8s-.8.6-2.5.6-3.5-1.6-6-1.6-4 1-4 1" fill="currentColor"/>',
  tag: '<path d="M4.5 12.3V6a1.5 1.5 0 0 1 1.5-1.5h6.3a1.5 1.5 0 0 1 1 .4l6 6a1.5 1.5 0 0 1 0 2.2l-6.2 6.2a1.5 1.5 0 0 1-2.2 0l-6-6a1.5 1.5 0 0 1-.4-1z"/><circle cx="8.6" cy="8.6" r="1.2" fill="currentColor" stroke="none"/>',
  comment: '<path d="M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4 3.2V16h-.5A1.5 1.5 0 0 1 5 14.500z"/>',
  sub: '<path d="M7 5v7a3 3 0 0 0 3 3h7"/><circle cx="7" cy="5" r="1.6"/><circle cx="18.5" cy="15" r="1.6"/>',
  repeat: '<path d="M5.5 11.5a6.5 6.5 0 0 1 11.3-4.2L18.500 9"/><path d="M18.5 5v4h-4"/><path d="M18.5 12.5a6.5 6.5 0 0 1-11.3 4.2L5.5 15"/><path d="M5.5 19v-4h4"/>',
  edit: '<path d="m5 19 .8-3.6L15.900 5.300a1.5 1.5 0 0 1 2.100 0l.7.7a1.5 1.5 0 0 1 0 2.100L8.600 18.200z"/><path d="m14.500 6.700 2.800 2.800"/>',
  trash: '<path d="M5.5 7.5h13M10 7.500V5.500h4v2M7 7.500l.7 10.600a1.500 1.500 0 0 0 1.500 1.400h5.600a1.500 1.500 0 0 0 1.500-1.400L17 7.500"/>',
  sliders: '<path d="M5 8h8M17 8h2M5 16h2M11 16h8"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
  wave: '<path d="M5 10v4M8.500 7v10M12 4.500v15M15.500 8v8M19 10.500v3" stroke-width="1.800"/>',
  target: '<circle cx="12" cy="12" r="7.500"/><circle cx="12" cy="12" r="3.500"/><circle cx="12" cy="12" r=".6" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="7.500"/><path d="M12 8v4.300l2.800 1.700"/>',
  sun: '<circle cx="12" cy="12" r="3.500"/><path d="M12 4v1.800M12 18.200V20M4 12h1.800M18.200 12H20M6.300 6.300l1.300 1.300M16.400 16.400l1.300 1.300M6.300 17.700l1.300-1.300M16.400 7.600l1.300-1.300"/>',
  sofa: '<path d="M6.500 11V8.500a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2V11"/><path d="M4.500 13a1.500 1.500 0 0 1 3 0v1.500h9V13a1.500 1.500 0 0 1 3 0v4h-15zM6.500 17v1.500M17.500 17v1.500"/>',
  nextwk: '<rect x="4.500" y="5.500" width="15" height="14" rx="2"/><path d="M4.500 9.500h15M8.500 3.500v3M15.500 3.500v3M9 14.500h6M12.800 12.300l2.200 2.200-2.200 2.200"/>',
  nodate: '<circle cx="12" cy="12" r="7.500"/><path d="m6.800 17.200 10.400-10.400"/>',
  grip: '<path d="M9.500 7h.01M14.500 7h.01M9.500 12h.01M14.500 12h.01M9.500 17h.01M14.500 17h.01" stroke-width="2.400"/>',
  list: '<path d="M9 7h10M9 12h10M9 17h10"/><path d="M5 7h.01M5 12h.01M5 17h.01" stroke-width="2.400"/>',
  board: '<rect x="4.500" y="5" width="6" height="14" rx="1.500"/><rect x="13.500" y="5" width="6" height="9" rx="1.500"/>',
  spark: '<path d="M12 4.500 13.600 10l5.400 2-5.400 2L12 19.500 10.400 14 5 12l5.400-2z"/>',
  gear: '<circle cx="12" cy="12" r="2.800"/><path d="M12 4.500v2M12 17.500v2M4.500 12h2M17.500 12h2M6.700 6.700l1.400 1.400M15.900 15.900l1.400 1.400M6.700 17.300l1.400-1.400M15.900 8.100l1.400-1.400"/>',
  sync: '<path d="M18.500 8.500A7 7 0 0 0 6 9.500M5.500 15.500a7 7 0 0 0 12.500-1"/><path d="M18.800 5v3.800H15M5.200 19v-3.800H9"/>',
  desc: '<path d="M5 7.500h14M5 12h14M5 16.500h8"/>',
  move: '<path d="M5 12h13M14 8l4 4-4 4"/><path d="M5 6v12"/>',
  copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 8.500V6.500a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
  link: '<path d="M10.500 13.500a3.500 3.500 0 0 0 5 0l3-3a3.500 3.500 0 0 0-5-5l-1 1"/><path d="M13.500 10.500a3.500 3.500 0 0 0-5 0l-3 3a3.500 3.500 0 0 0 5 5l1-1"/>',
  star: '<path d="m12 4.800 2.200 4.600 5 .7-3.600 3.500.9 5-4.500-2.400-4.500 2.400.9-5L4.800 10.100l5-.7z"/>',
  starf: '<path d="m12 4.800 2.200 4.600 5 .7-3.600 3.500.9 5-4.500-2.400-4.500 2.400.9-5L4.800 10.100l5-.7z" fill="currentColor"/>',
  lock: '<rect x="6.500" y="11" width="11" height="8" rx="1.800"/><path d="M9 11V8.500a3 3 0 0 1 6 0V11"/>',
  help: '<circle cx="12" cy="12" r="7.500"/><path d="M9.800 9.800a2.300 2.300 0 1 1 3.300 2.100c-.7.400-1.100.9-1.100 1.600"/><path d="M12 16.300h.01" stroke-width="2"/>',
  drop: '<path d="M12 4.500s5.500 5.600 5.500 9.300a5.500 5.500 0 0 1-11 0C6.500 10.100 12 4.500 12 4.500z"/>',
  fire: '<path d="M12 4s4.500 3.600 4.500 8.500a4.500 4.500 0 0 1-9 0c0-1.500.6-2.600 1.300-3.300.3 1.100.9 1.700 1.500 1.700C10.300 8.500 12 7 12 4z"/>',
  person: '<circle cx="12" cy="8.500" r="3"/><path d="M5.500 19a6.500 6.500 0 0 1 13 0"/>',
  bin: '<rect x="6" y="7.500" width="12" height="12" rx="1.500"/><path d="M4.500 7.500h15M10 4.500h4"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  expand: '<path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6"/>',
  shrink: '<path d="M19 10h-5V5M14 10l5-5M5 14h5v5M10 14l-5 5"/>',
  notneeded: '<circle cx="12" cy="12" r="7.500"/><path d="m9.300 9.300 5.400 5.400M14.700 9.300l-5.400 5.400"/>',
  cross: '<path d="m7 7 10 10M17 7 7 17" stroke-width="2.400"/>',
  undo: '<path d="M8 8.500h6.500a4.500 4.500 0 0 1 0 9H8"/><path d="m11 5.500-3 3 3 3"/>',
};
function Ic({ n, s = 24, style }) {
  return html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style=${style} dangerouslySetInnerHTML=${{ __html: ICONS[n] || '' }}></svg>`;
}
function TodayIcon({ s = 24 }) {
  const d = nowDate().getDate();
  return html`<svg width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true">
    <rect x="4.500" y="5.500" width="15" height="14" rx="2"/><path d="M4.500 9.500h15" /><text x="12" y="17" text-anchor="middle" font-size="7.500" font-weight="700" fill="currentColor" stroke="none" font-family="inherit">${d}</text></svg>`;
}
const Hash = ({ color, s = 24 }) => html`<span class="hashc" style=${{ color: colorOf(color), width: s + 'px', display: 'inline-grid', placeItems: 'center', height: s + 'px', flex: 'none' }} aria-hidden="true">#</span>`;

/* ---- Markdown (builds elements, never raw HTML) ---- */
const MD_SRC = '(`[^`\\n]+`)|\\[([^\\]\\n]+)\\]\\(((?:https?:\\/\\/|mailto:)[^\\s)]+)\\)|\\*\\*([^*\\n]+?)\\*\\*|~~([^~\\n]+?)~~|\\*([^*\\s][^*\\n]*?)\\*|(https?:\\/\\/[^\\s<>]+)';
function mdInline(src) {
  const out = [], re = new RegExp(MD_SRC, 'g'); let last = 0, m; src = String(src == null ? '' : src);
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    if (m[1]) out.push(html`<code>${m[1].slice(1, -1)}</code>`);
    else if (m[2]) out.push(html`<a href=${m[3]} target="_blank" rel="noopener noreferrer" onClick=${stop}>${mdInline(m[2])}</a>`);
    else if (m[4]) out.push(html`<b>${mdInline(m[4])}</b>`);
    else if (m[5]) out.push(html`<s>${mdInline(m[5])}</s>`);
    else if (m[6]) out.push(html`<i>${mdInline(m[6])}</i>`);
    else if (m[7]) {
      let u = m[7]; const t = /[.,;:!?'"\])）」】。、]+$/.exec(u);
      if (t) { u = u.slice(0, -t[0].length); re.lastIndex -= t[0].length; }
      out.push(html`<a href=${u} target="_blank" rel="noopener noreferrer" onClick=${stop}>${u}</a>`);
    }
    last = re.lastIndex;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}
function mdBlocks(src) {
  const lines = String(src || '').replace(/\r/g, '').split('\n'), out = []; let i = 0, para = [];
  const flush = () => {
    if (!para.length) return; const kids = [];
    para.forEach((l, k) => { if (k) kids.push(html`<br/>`); kids.push(...mdInline(l)); });
    out.push(html`<p>${kids}</p>`); para = [];
  };
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*```/.test(l)) { flush(); const buf = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]); i++; out.push(html`<pre>${buf.join('\n')}</pre>`); continue; }
    const UL = /^\s*[-*•]\s+(.*)$/, OL = /^\s*(\d+)[.)]\s+(.*)$/, ul = UL.exec(l), ol = OL.exec(l);
    if (ul || ol) {
      flush(); const items = [], ordered = !ul;
      while (i < lines.length) { const a = (ordered ? OL : UL).exec(lines[i]); if (!a) break; items.push(html`<li>${mdInline(ordered ? a[2] : a[1])}</li>`); i++; }
      out.push(ordered ? html`<ol start=${+ol[1]}>${items}</ol>` : html`<ul>${items}</ul>`); continue;
    }
    if (!l.trim()) { flush(); i++; continue; }
    para.push(l); i++;
  }
  flush(); return out;
}
const Md = ({ text }) => html`<div class="md">${mdBlocks(text)}</div>`;
const firstLine = s => { const l = String(s || '').split('\n').find(x => x.trim()) || ''; return l.length > 260 ? l.slice(0, 260) : l; };
const isHeading = t => /^\*\s/.test(t.content || '');
const titleOf = t => (isHeading(t) ? t.content.replace(/^\*\s+/, '') : t.content || '');

/* ---- due date display ---- */
function fmtDay(s, st, withYear) {
  const d = fromYmd(s), y = d.getFullYear() !== nowDate().getFullYear() || withYear ? ' ' + d.getFullYear() : '';
  return (st && st.dateFormat === 'MDY' ? MON[d.getMonth()] + ' ' + d.getDate() : d.getDate() + ' ' + MON[d.getMonth()]) + y;
}
function dueInfo(due, st) {
  if (!due || !due.date) return null;
  const today = todayYmd(), n = diffDays(due.date, today);
  let cls = n < 0 ? 'over' : n === 0 ? 'today' : n === 1 ? 'tom' : n < 7 ? 'week' : 'later';
  if (n === 0 && due.time && due.time < nowHM()) cls = 'over';
  let text = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? WDN[fromYmd(due.date).getDay()] : fmtDay(due.date, st);
  if (due.time) text += ' ' + due.time;
  return { text, cls, n };
}
const dayHeader = (s, st) => {
  const n = diffDays(s, todayYmd()), w = WDN[fromYmd(s).getDay()];
  return [fmtDay(s, st), n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : null, w].filter(Boolean).join(' ‧ ');
};
const fmtDur = m => (m >= 60 ? (m % 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m / 60 + 'h') : m + 'm');
const fmtStamp = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== nowDate().getFullYear() ? ' ' + d.getFullYear() : '') + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
