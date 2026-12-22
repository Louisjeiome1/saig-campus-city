const paths = {
  desk: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  people: 'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 20v-1a7 5 0 0 1 14 0v1M16 4.5a4 4 0 0 1 0 7M18 15q4 1 4 5',
  rules: 'M4 7h9m4 0h3M4 17h3m4 0h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  stats: 'M4 4v16h17M9 15v-4m5 4V5m5 10V8',
  history: 'M3 10a9 9 0 1 1 1 7M3 4v6h6M12 7v5l4 2',
  sample: 'M9 3h6v4H9zM8 5H5v16h14V5h-3M9 12h6M9 16h4',
  edit: 'm14 6 4 4m-2-6a2.8 2.8 0 0 1 4 4L8 20l-5 1 1-5Z',
  right: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  aim: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 2v4m10 6h-4m-6 10v-4M2 12h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  save: 'M4 3h12l5 5v13H4ZM8 3v6h7V3m-7 18v-8h9v8',
  send: 'M21 3 3 10l7 4 4 7 7-18ZM10 14 21 3',
  close: 'M5 5l14 14M5 19 19 5',
  add: 'M12 4v16M4 12h16',
  check: 'm4 12 5 5L20 6',
  shield: 'M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8 12l3 3 5-6',
  heart: 'M12 21 4 13C-2 6 7-1 12 7c5-8 14-1 8 6Z',
  list: 'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 3c-1 0-1 1-1 2m0 3v.1',
  run: 'M6 4 20 12 6 20Z',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  replay: 'M4 9a9 9 0 1 1 1 8M4 3v6h6',
  wave: 'M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z'
};

export function icon(name, size = 18) {
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85" aria-hidden="true">
    <path d="${paths[name]}"/></svg>`;
}

const palette = [
  ['#dceeff', '#3689ec', '#1362c9'], ['#d5f6ed', '#24baa6', '#098481'],
  ['#ffefd5', '#ffaf5a', '#d57929'], ['#e9e4ff', '#977be7', '#6954c2'],
  ['#ffe1ea', '#f7899c', '#cd536f'], ['#d8f4fa', '#42b9da', '#117eaa']
];

export function dolphin(id = 0) {
  const [paper, body, fin] = palette[Math.max(0, id - 1) % palette.length];
  return `<svg class="${id ? 'avatar' : 'logo'}" viewBox="0 0 64 64" aria-hidden="true">
    ${id ? `<circle cx="32" cy="32" r="32" fill="${paper}"/>` : ''}
    <g transform="${id ? 'translate(2 4) scale(.94)' : 'translate(-3 -1) scale(1.08)'}">
      <circle cx="49" cy="9" r="3.8" fill="${id ? '#fff' : '#34c6d8'}"/>
      <circle cx="56" cy="17" r="2.7" fill="${id ? '#fff' : '#2d7dff'}"/>
      <path d="M26 24q-2-9-12-10 9-6 21 3M15 42Q6 34 2 41q7 1 9 7-7 3-6 9 11-2 14-12Z" fill="${id ? fin : '#1649c9'}"/>
      <path d="M11 46c-1-17 9-31 26-31 11 0 17 7 18 15 7 4 4 9-3 11-10 14-31 4-36 7Z" fill="${id ? body : '#1964ef'}"/>
      <path d="M16 47q9-14 23-10 11 3 18-2-4 12-23 13-13-2-18 0" fill="${id ? 'white' : '#84e1f1'}"/>
      <path d="M25 40q-3 7 7 14 4-7 3-12" fill="${id ? fin : '#114eca'}"/>
      <circle cx="43" cy="29" r="3" fill="#0a335e"/><circle cx="44" cy="28" r="1" fill="#fff"/>
      <path d="M46 35q4 4 10 0" fill="none" stroke="#15375d" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M23 25q4-5 12-6" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none" opacity=".48"/>
    </g></svg>`;
}

function placeBadge(p, occupied) {
  const x = p.x / 2, y = p.y / 2;
  const width = 48 + p.name.length * 19;
  const options = [[-width/2, -51], [-width/2, 11], [12, -25], [-width-12, -25],
                   [-width/2, -97], [-width/2, 57], [15, -80], [-width-15, -80]];
  const positions = options.map(([dx, dy]) => ({
    left: Math.max(5, Math.min(x + dx, 995 - width)), top: y + dy, width, height: 40
  }));
  const box = positions.find(b => b.top >= 4 && b.top <= 316 && occupied.every(o =>
    b.left + width + 3 <= o.left || b.left >= o.left + o.width + 3 ||
    b.top + 43 <= o.top || b.top >= o.top + o.height + 3
  )) ?? positions.find(b => b.top >= 4 && b.top <= 316);
  occupied.push(box);
  return box;
}

function mapBadge(p, index, winner, {left, top, width}) {
  const x = p.x / 2, y = p.y / 2;
  const color = winner ? '#087e68' : '#155be5';
  return `<g class="map-badge">
    <path d="M${x} ${y}L${left + width / 2} ${top + 20}" stroke="${color}" stroke-width="2"/>
    <circle cx="${x}" cy="${y}" r="7" fill="${color}" stroke="white" stroke-width="3"/>
    <g transform="translate(${left} ${top})">
      <rect width="${width}" height="40" rx="20" fill="${color}" stroke="white" stroke-width="2.5"/>
      <circle cx="21" cy="20" r="13" fill="white"/>
      <text x="21" y="26" font-size="17" fill="${color}">${index + 1}</text>
      <text x="${(width + 32) / 2}" y="26" font-size="18" fill="white">${p.name}</text>
    </g></g>`;
}

export function campusMap(sites, order, turn) {
  const site = order.demand.site;
  const [east, south] = sites[site];
  const x = east / 2, y = south / 2;
  const radius = turn?.radius ?? order.demand.radius;
  const chosen = (turn?.replies ?? []).map(r => order.ranking.find(p => p.id === r.id));
  const previous = new Set(order.rounds.flatMap(t => t.replies.map(r => r.id)));
  const occupied = [{left:x-59, top:y-48, width:118, height:87}];
  const boxes = chosen.map(p => placeBadge(p, occupied));
  const minX = Math.min(...occupied.map(box => box.left)) - 24;
  const maxX = Math.max(...occupied.map(box => box.left + box.width)) + 24;
  const windowWidth = Math.min(1000, Math.max(620, maxX - minX));
  const origin = Math.max(0, Math.min(1000 - windowWidth, (minX + maxX - windowWidth) / 2));
  const places = Object.entries(sites).filter(([name, [a, b]]) =>
    name !== site && Math.abs(a - east) > 200 &&
    boxes.every(box => a/2 + 55 < box.left || a/2 - 55 > box.left + box.width ||
      b/2 + 15 < box.top || b/2 - 15 > box.top + box.height)
  ).map(([name, [a, b]]) => `<text class="site" x="${a / 2}" y="${b / 2 + 5}">${name}</text>`).join('');
  const others = order.ranking.filter(p => !p.reasons.length && !chosen.includes(p)).map(p =>
    `<circle cx="${p.x / 2}" cy="${p.y / 2}" r="7" fill="${previous.has(p.id) ? '#8996a5' : '#0e9483'}" stroke="white" stroke-width="3"/>`
  ).join('');
  const lines = chosen.map(p =>
    `<path d="M${x} ${y} L${p.x / 2} ${p.y / 2}" stroke="#2366ea" stroke-width="3.5" stroke-dasharray="5 7" stroke-linecap="round"/>`
  ).join('');
  const badges = chosen.map((p, i) => mapBadge(p, i, p.id === order.winner, boxes[i])).join('');
  return `<div class="map" role="img" aria-label="虚拟校园，${site}周边 ${radius} 米。${chosen.map(p => p.name + p.meters + ' 米').join('，')}">
    <div class="map-plane" style="--map-width:${100000 / windowWidth}%;--map-offset:${-100 * origin / windowWidth}%">
    <svg viewBox="0 0 1000 360" aria-hidden="true">
      <circle cx="${x}" cy="${y}" r="${radius / 2}" fill="#367efb" fill-opacity=".11" stroke="#3375ec" stroke-width="2.5" stroke-dasharray="9 7"/>
      ${places}${lines}${others}
      <g class="map-badge" transform="translate(${x} ${y})">
        <ellipse rx="14" ry="5" fill="#b57529" opacity=".4"/>
        <path d="M0 0C-34-29-19-48 0-48S34-29 0 0Z" fill="#ff7438" stroke="white" stroke-width="3"/>
        <circle cy="-28" r="7.8" fill="white"/>
        <rect x="-59" y="6" width="118" height="33" rx="10" fill="#153452"/>
        <text fill="white" y="29" font-size="18">${site}</text>
      </g>${badges}
    </svg></div>
    <div class="map-key">${icon('aim')}${radius} 米范围</div>
    <div class="legend"><span>本轮</span><span>候选</span>${order.rounds.length > 1 ? '<span>已问</span>' : ''}</div>
    <span class="attribution">虚拟校园 · AI 辅助绘制</span>
  </div>`;
}
