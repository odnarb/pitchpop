const paths = {
  bolt: '<path d="M14 2 4 14h7l-1 8 10-13h-7z" fill="currentColor"/>',
  book: '<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14"/>',
  tape: '<rect x="2" y="4" width="20" height="16" rx="3"/><circle cx="8" cy="11" r="2.5"/><circle cx="16" cy="11" r="2.5"/><path d="M8 13.5h8M6 20l1.5-3h9l1.5 3"/>',
  record: '<circle cx="12" cy="12" r="8" fill="currentColor" stroke="none"/>',
  right: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M6 12h12M12 6v12"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  trash: '<path d="M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7"/>',
  shuffle: '<path d="M3 6h2c6 0 7 12 13 12h3l-3-3m0 6 3-3M3 18h2c2 0 3-1 4-3m5-6c2-3 3-3 7-3l-3-3m0 6 3-3"/>',
  library: '<path d="M3 5v14M8 4v16M13 6v13M17 4l4 15"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M3.5 15.5V19a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3.5"/>',
  settings: '<path d="M9.5 2h5l.55 2.4 1.95 1.13 2.38-.72 2.5 4.35-1.81 1.67v2.28l1.81 1.68-2.5 4.35-2.38-.72-1.95 1.13L14.5 22h-5l-.55-2.45L7 18.42l-2.38.72-2.5-4.35 1.81-1.68v-2.28L2.12 9.16l2.5-4.35L7 5.53 8.95 4.4z"/><circle cx="12" cy="12" r="3.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  star: '<path fill="#ffce54" stroke="#ffe195" stroke-width="1.2" d="M10.72 2.95q1.28-2.63 2.56 0l2.2 4.68 5.2.75q2.72.4.73 2.37l-3.77 3.7.9 5.15q.45 2.7-1.93 1.4L12 18.54 7.39 21q-2.38 1.3-1.93-1.4l.9-5.15-3.77-3.7Q.6 8.78 3.32 8.38l5.2-.75z"/>',
  flame: '<g stroke="none"><path fill="#ff7655" d="M12.4 1c.3 5.9-6.6 7.4-5.3 12.6-2.3-1.2-2-4.4-2-4.4C-1 18.5 7.1 23 12 23c8.4 0 12.3-9.5 5.8-16 .3 2.1-.7 3.5-1.5 4.2 1.2-5-1.5-8.7-3.9-10.2Z"/><path fill="#ffda65" d="M12.6 12.6c-.2 3.2-4.8 4.6-4.3 7.3.6 3.9 7.4 4.3 8-.4.2-2.2-1.8-4.3-3.7-6.9Z"/></g>',
  mic: '<rect x="8.5" y="2" width="7" height="13" rx="3.5"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-3 0h6"/>',
  restart: '<path d="M3.5 10a8.5 8.5 0 1 1 1.3 7M3.5 4.5V10H9"/>',
  play: '<path fill="currentColor" stroke="none" d="M5.5 4.8q0-3 2.6-1.6l12 7.2q2.5 1.6 0 3.2l-12 7.2q-2.6 1.4-2.6-1.6z"/>',
  pause: '<path stroke-width="5" d="M7.5 5v14m9-14v14"/>',
  stop: '<rect x="5" y="5" width="14" height="14" fill="currentColor" rx="2"/>',
  volume: '<path d="M11 4 5.8 8H2v8h3.8L11 20zM15 8a5.5 5.5 0 0 1 0 8m3-11a9.4 9.4 0 0 1 0 14"/>',
  muted: '<path d="M11 4 5.8 8H2v8h3.8L11 20zM16 9l6 6m0-6-6 6"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4 2.82q-1 .46-1 1.75m0 3.4v.05"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  wave: '<path d="M3 10v4m4.5-8v12M12 3v18m4.5-14v10M21 10v4"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  headphones: '<path d="M3 15v-3a9 9 0 1 1 18 0v3"/><rect x="3" y="13" width="5" height="8" rx="2"/><rect x="16" y="13" width="5" height="8" rx="2"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
};

export function icon(el, name = el.dataset.icon) {
  if (el.firstChild && el.dataset.icon === name) return;
  el.dataset.icon = name;
  el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">' + paths[name] + '</svg>';
}
document.querySelectorAll('[data-icon]').forEach(el => icon(el));
