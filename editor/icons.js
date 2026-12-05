const paths = {
  server: 'M4 5h16v6H4z M4 13h16v6H4z M7 8h.01 M7 16h.01 M15 8h2 M15 16h2',
  code: 'm8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18',
  form: 'M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-6 3v4',
  grid: 'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z',
  shield: 'M12 22S4 18 4 11V5l8-3 8 3v6c0 7-8 11-8 11z',
  alert: 'm10.3 4.7-8 14A1.5 1.5 0 0 0 3.6 21h16.8a1.5 1.5 0 0 0 1.3-2.3l-8-14a2 2 0 0 0-3.4 0zM12 9v4m0 4h.01',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm5-4a4 4 0 0 1 0 8',
  layers: 'm12 2 10 5-10 5L2 7zm10 10-10 5-10-5m20 5-10 5-10-5',
  hash: 'M5 9h15M3 15h15M11 3 7 21m10-18-4 18',
  role: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z',
  auto: 'm13 2-9 12h7l-1 8 10-13h-7z',
  door: 'M3 21h18M6 21V4h12v17m-4-8h.01',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 1 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 1 0 6 6l2-2',
  smile: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM8 10h.01M16 10h.01m-8 5a5 5 0 0 0 8 0',
  sticker: 'M20 12v-6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6m8-8-8 8v-5a3 3 0 0 1 3-3z',
  sound: 'M3 9h4l5-4v14l-5-4H3zm13 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12',
  plus: 'M12 5v14M5 12h14',
  folder: 'M3 7h7l2 2h9v10H3z',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  check: 'm4 12 5 5L20 6',
  trash: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
  book: 'M3 4h6l3 2 3-2h6v15h-6l-3 2-3-2H3zm9 2v15',
  grip: 'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
  chevron: 'm9 6 6 6-6 6',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('icon');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name] ?? paths.grid);
  svg.append(path);
  return svg;
}

export function addIcon(node, name) {
  node.prepend(icon(name));
  return node;
}
