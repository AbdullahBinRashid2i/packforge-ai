// Vector "hero" pictures for each product theme.
// Used when there is no AI photo (mock mode, no image key, or the image call failed),
// so a design never shows an empty spot. Each one has depth: gradients,
// highlights and a soft ground shadow, so it sits IN the design, not on top of it.
// Returns an SVG string (400 x 400, transparent background).

function rnd(seed) {
  let a = (Number(seed) || 1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const groundShadow = (cx = 200, cy = 350, rx = 150, ry = 22, a = 0.45) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#gShadow)" opacity="${a}"/>`;

const baseDefs = `
  <radialGradient id="gShadow"><stop offset="0" stop-color="#000" stop-opacity="0.75"/><stop offset="0.6" stop-color="#000" stop-opacity="0.25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
  <linearGradient id="gWood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A86A3D"/><stop offset="0.5" stop-color="#7A4524"/><stop offset="1" stop-color="#4A2812"/></linearGradient>
  <linearGradient id="gWoodRim" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5C3418"/><stop offset="0.5" stop-color="#B57A48"/><stop offset="1" stop-color="#5C3418"/></linearGradient>
  <radialGradient id="gShine" cx="0.35" cy="0.3" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;

function woodBowl(fillInside = "") {
  return `
  <path d="M 70 230 Q 200 390 330 230 Z" fill="url(#gWood)"/>
  <path d="M 92 262 Q 200 360 308 262" fill="none" stroke="#2E1709" stroke-opacity="0.25" stroke-width="3"/>
  ${fillInside}
  <ellipse cx="200" cy="230" rx="130" ry="22" fill="none" stroke="url(#gWoodRim)" stroke-width="8"/>`;
}

function dateFruit(x, y, rot, s = 1, shade = 0) {
  const c1 = shade ? "#5A2410" : "#7A3416";
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
    <ellipse cx="0" cy="0" rx="22" ry="38" fill="url(#gDate)"/>
    <ellipse cx="0" cy="0" rx="22" ry="38" fill="${c1}" opacity="${shade ? 0.35 : 0}"/>
    <path d="M -10 -22 Q -4 -6 -12 10 M 6 -26 Q 12 -4 4 18 M -2 8 Q 6 20 -4 30" fill="none" stroke="#2A0E04" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round"/>
    <ellipse cx="-8" cy="-16" rx="7" ry="14" fill="url(#gShine)"/>
    <path d="M -4 -38 L -3 -44 L 4 -44 L 4 -38 Z" fill="#C9A26B"/>
  </g>`;
}

function bean(x, y, rot, s = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
    <ellipse cx="0" cy="0" rx="15" ry="21" fill="url(#gBean)"/>
    <path d="M 2 -19 C -8 -8 8 4 -2 19" fill="none" stroke="#1C0A03" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="-6" cy="-8" rx="4" ry="8" fill="url(#gShine)"/>
  </g>`;
}

function chili(x, y, rot, s = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
    <path d="M -40 -6 C -20 -18 10 -14 34 -2 C 44 4 50 12 54 22 C 36 16 10 10 -18 8 C -32 7 -44 4 -40 -6 Z" fill="url(#gChili)"/>
    <path d="M -36 -4 C -16 -12 10 -8 30 0" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>
    <path d="M -40 -6 C -48 -10 -52 -18 -50 -26" fill="none" stroke="#3E7A2A" stroke-width="5" stroke-linecap="round"/>
  </g>`;
}

function leafShape(x, y, rot, s = 1, color = "#3E8E3A") {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">
    <path d="M 0 0 C 20 -30 70 -34 96 -6 C 66 18 22 22 0 0 Z" fill="${color}"/>
    <path d="M 0 0 C 30 -8 60 -10 96 -6" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="2"/>
  </g>`;
}

const HERO_BUILDERS = {
  dates(r) {
    let pile = "";
    const spots = [[150, 200, -30], [205, 188, 10], [255, 200, 35], [175, 160, -10], [232, 158, 20], [128, 222, -55], [280, 226, 60]];
    spots.forEach(([x, y, a], i) => { pile += dateFruit(x, y, a + (r() * 10 - 5), 1, i > 4 ? 1 : 0); });
    let frond = "";
    for (let i = 0; i < 9; i++) frond += leafShape(250 + i * 12, 110 - i * 9, -20 - i * 6, 0.75, i % 2 ? "#2F7A35" : "#3F9440");
    return `<defs>${baseDefs}<radialGradient id="gDate" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#B8622C"/><stop offset="0.55" stop-color="#6E2A0E"/><stop offset="1" stop-color="#3A1405"/></radialGradient></defs>
    ${groundShadow(200, 340, 160, 26)}
    <g opacity="0.95">${frond}</g>
    ${woodBowl(pile)}
    ${dateFruit(110, 330, -75, 0.95)}${dateFruit(300, 336, 70, 0.9, 1)}`;
  },
  spice(r) {
    let specks = "";
    for (let i = 0; i < 90; i++) {
      const x = 90 + r() * 220;
      const y = 150 + r() * 80;
      if ((x - 200) ** 2 / 110 ** 2 + (y - 232) ** 2 / 90 ** 2 > 1) continue;
      specks += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.8 + r() * 1.8).toFixed(1)}" fill="${r() > 0.5 ? "#7A2E0E" : "#F2A65A"}" opacity="0.7"/>`;
    }
    const mound = `<path d="M 72 232 Q 110 120 200 118 Q 290 120 328 232 Z" fill="url(#gPowder)"/>${specks}`;
    const anise = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M 0 -26 L 7 -7 L 26 -8 L 10 4 L 16 24 L 0 12 L -16 24 L -10 4 L -26 -8 L -7 -7 Z" fill="#6B3415" stroke="#3E1A08" stroke-width="2"/><circle r="5" fill="#C98A4B"/></g>`;
    const cinnamon = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="-60" y="-9" width="120" height="18" rx="9" fill="#9A5226"/><rect x="-60" y="-9" width="120" height="7" rx="3" fill="#C27A44"/><ellipse cx="60" cy="0" rx="5" ry="9" fill="#6E3415"/></g>`;
    const cardamom = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})"><ellipse rx="9" ry="15" fill="#8DAA4E"/><path d="M 0 -14 L 0 14" stroke="#5E7A2E" stroke-width="1.5"/></g>`;
    return `<defs>${baseDefs}<radialGradient id="gPowder" cx="0.45" cy="0.25" r="0.85"><stop offset="0" stop-color="#E8873A"/><stop offset="0.6" stop-color="#B9531E"/><stop offset="1" stop-color="#7A3210"/></radialGradient><linearGradient id="gChili" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E5322A"/><stop offset="1" stop-color="#8E0F0B"/></linearGradient></defs>
    ${groundShadow(200, 345, 175, 28)}
    ${cinnamon(120, 312, -12)}${cinnamon(285, 300, 18)}
    ${woodBowl(mound)}
    ${chili(330, 330, 20, 0.75)}${chili(70, 330, 160, 0.7)}
    ${anise(200, 352, 1)}${anise(355, 268, 0.7)}${anise(52, 270, 0.7)}
    ${cardamom(150, 360, 40)}${cardamom(250, 362, -30)}${cardamom(95, 290, 70)}`;
  },
  coffee(r) {
    let beans = "";
    const spots = [[80, 330, 20], [120, 350, -40], [300, 344, 60], [340, 320, 10], [260, 362, -10], [60, 300, 80], [150, 372, 30], [330, 368, -60]];
    spots.forEach(([x, y, a]) => { beans += bean(x, y, a + r() * 20, 0.9 + r() * 0.3); });
    return `<defs>${baseDefs}
      <linearGradient id="gCup" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#D9D6D0"/><stop offset="0.35" stop-color="#FFFFFF"/><stop offset="1" stop-color="#BDB8AF"/></linearGradient>
      <radialGradient id="gCoffee" cx="0.5" cy="0.5" r="0.6"><stop offset="0" stop-color="#5A2E14"/><stop offset="0.75" stop-color="#2A1206"/><stop offset="0.9" stop-color="#B07A48"/><stop offset="1" stop-color="#6E4222"/></radialGradient>
      <radialGradient id="gBean" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#8A4A22"/><stop offset="0.6" stop-color="#4E220C"/><stop offset="1" stop-color="#2A0F03"/></radialGradient>
      <linearGradient id="gSteam" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    ${groundShadow(200, 338, 170, 26)}
    <ellipse cx="200" cy="318" rx="150" ry="30" fill="url(#gCup)"/>
    <ellipse cx="200" cy="312" rx="110" ry="18" fill="#000" opacity="0.12"/>
    <path d="M 300 210 C 352 205 352 270 292 272" fill="none" stroke="url(#gCup)" stroke-width="16"/>
    <path d="M 105 180 L 295 180 L 282 280 C 276 304 250 316 200 316 C 150 316 124 304 118 280 Z" fill="url(#gCup)"/>
    <ellipse cx="200" cy="180" rx="95" ry="20" fill="url(#gCoffee)"/>
    <path d="M 170 150 C 150 120 190 100 170 60" fill="none" stroke="url(#gSteam)" stroke-width="9" stroke-linecap="round"/>
    <path d="M 215 150 C 195 115 235 95 212 45" fill="none" stroke="url(#gSteam)" stroke-width="7" stroke-linecap="round"/>
    <path d="M 120 200 C 130 260 150 290 175 300" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="5" stroke-linecap="round"/>
    ${beans}`;
  },
  tea(r) {
    let leaves = "";
    for (let i = 0; i < 6; i++) leaves += leafShape(60 + i * 55 + r() * 10, 345 - (i % 2) * 18, -30 + r() * 60, 0.6, i % 2 ? "#4C8A2E" : "#6AA83A");
    return `<defs>${baseDefs}<linearGradient id="gTea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D9B24A"/><stop offset="1" stop-color="#8E6A12"/></linearGradient><linearGradient id="gGlass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.3" stop-color="#fff" stop-opacity="0.1"/><stop offset="1" stop-color="#fff" stop-opacity="0.4"/></linearGradient></defs>
    ${groundShadow(200, 342, 160, 24)}
    ${leafShape(250, 140, -50, 1.1, "#3F7F2A")}${leafShape(140, 150, -140, 1, "#5C9A34")}
    <path d="M 120 140 L 280 140 L 262 320 C 258 336 142 336 138 320 Z" fill="url(#gTea)" opacity="0.92"/>
    <path d="M 120 140 L 280 140 L 262 320 C 258 336 142 336 138 320 Z" fill="url(#gGlass)"/>
    <ellipse cx="200" cy="142" rx="80" ry="12" fill="#E9CB6A"/>
    <ellipse cx="200" cy="140" rx="80" ry="12" fill="none" stroke="#fff" stroke-opacity="0.8" stroke-width="3"/>
    ${leaves}`;
  },
  chocolate(r) {
    const piece = (x, y, a, s) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><rect x="-60" y="-40" width="120" height="80" rx="6" fill="#3A1A0A"/><rect x="-54" y="-34" width="52" height="30" rx="4" fill="url(#gChoc)"/><rect x="2" y="-34" width="52" height="30" rx="4" fill="url(#gChoc)"/><rect x="-54" y="4" width="52" height="30" rx="4" fill="url(#gChoc)"/><rect x="2" y="4" width="52" height="30" rx="4" fill="url(#gChoc)"/></g>`;
    let beans = "";
    [[70, 340, 30], [330, 330, -20], [300, 365, 50]].forEach(([x, y, a]) => { beans += bean(x, y, a, 1.1); });
    return `<defs>${baseDefs}<linearGradient id="gChoc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A3E1E"/><stop offset="0.5" stop-color="#4E220C"/><stop offset="1" stop-color="#2E1205"/></linearGradient><radialGradient id="gBean" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#9A5A32"/><stop offset="1" stop-color="#3A1405"/></radialGradient><linearGradient id="gMelt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8A4A26"/><stop offset="1" stop-color="#3A1405"/></linearGradient></defs>
    ${groundShadow(200, 345, 170, 26)}
    <path d="M 40 300 C 80 230 160 270 200 240 C 250 205 300 250 360 210 C 370 260 330 320 260 330 C 190 340 110 340 40 300 Z" fill="url(#gMelt)"/>
    <path d="M 70 292 C 120 260 170 280 210 256" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="5" stroke-linecap="round"/>
    ${piece(160, 190, -18, 1)}${piece(250, 160, 22, 0.9)}${piece(215, 255, 6, 0.85)}
    ${beans}`;
  },
  cookies(r) {
    const cookie = (x, y, s, face = false) => {
      let chips = "";
      for (let i = 0; i < 7; i++) {
        const cx = (r() * 2 - 1) * 70;
        const cy = (r() * 2 - 1) * (face ? 70 : 14);
        if (face && cx * cx + cy * cy > 70 * 70) continue;
        chips += `<path d="M ${cx.toFixed(1)} ${(cy - 7).toFixed(1)} l 8 10 l -12 2 z" fill="#3A1A0A"/>`;
      }
      return face
        ? `<g transform="translate(${x} ${y}) scale(${s})"><circle r="88" fill="#8C5426"/><circle r="84" fill="url(#gCookie)"/>${chips}<circle r="84" fill="url(#gShine)" opacity="0.5"/></g>`
        : `<g transform="translate(${x} ${y}) scale(${s})"><ellipse cx="0" cy="10" rx="96" ry="26" fill="#8C5426"/><ellipse cx="0" cy="0" rx="96" ry="26" fill="url(#gCookie)"/>${chips}</g>`;
    };
    let crumbs = "";
    for (let i = 0; i < 16; i++) crumbs += `<circle cx="${(60 + r() * 280).toFixed(1)}" cy="${(330 + r() * 30).toFixed(1)}" r="${(2 + r() * 4).toFixed(1)}" fill="${r() > 0.6 ? "#3A1A0A" : "#C98A48"}"/>`;
    return `<defs>${baseDefs}<radialGradient id="gCookie" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#E9B46A"/><stop offset="0.7" stop-color="#C7843E"/><stop offset="1" stop-color="#9A5E26"/></radialGradient></defs>
    ${groundShadow(200, 345, 170, 26)}
    ${cookie(170, 300, 1)}${cookie(175, 262, 0.98)}${cookie(165, 224, 0.96)}${cookie(172, 186, 0.95)}
    ${cookie(285, 240, 0.85, true)}
    ${crumbs}`;
  },
  chips(r) {
    const chip = (x, y, a, s) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M -60 50 C -30 -10 -8 -46 4 -66 C 22 -36 44 8 66 52 C 22 64 -18 64 -60 50 Z" fill="url(#gChip)" stroke="#B35A12" stroke-width="2"/><g fill="#B8320E" opacity="0.6">${[0, 1, 2, 3, 4, 5, 6].map(() => `<circle cx="${(r() * 80 - 40).toFixed(1)}" cy="${(r() * 80 - 20).toFixed(1)}" r="${(1.5 + r() * 2.5).toFixed(1)}"/>`).join("")}</g><path d="M -40 40 C -20 0 -4 -30 4 -50" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="4" stroke-linecap="round"/></g>`;
    let dust = "";
    for (let i = 0; i < 40; i++) dust += `<circle cx="${(40 + r() * 320).toFixed(1)}" cy="${(60 + r() * 280).toFixed(1)}" r="${(1 + r() * 2.2).toFixed(1)}" fill="#F7B733" opacity="${(0.4 + r() * 0.5).toFixed(2)}"/>`;
    return `<defs>${baseDefs}<linearGradient id="gChip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD15C"/><stop offset="0.55" stop-color="#F29A2E"/><stop offset="1" stop-color="#D8661A"/></linearGradient><linearGradient id="gChili" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E5322A"/><stop offset="1" stop-color="#8E0F0B"/></linearGradient></defs>
    ${groundShadow(200, 350, 160, 22, 0.35)}
    ${dust}
    ${chip(130, 240, -20, 1.2)}${chip(250, 220, 25, 1.25)}${chip(200, 130, 160, 0.9)}${chip(305, 115, -40, 0.7)}${chip(85, 120, 30, 0.65)}
    ${chili(220, 330, -10, 0.9)}`;
  },
  nuts(r) {
    const almond = (x, y, a, s) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M 0 -34 C 18 -20 24 0 22 14 C 20 28 10 34 0 34 C -10 34 -20 28 -22 14 C -24 0 -18 -20 0 -34 Z" fill="url(#gAlmond)"/><path d="M -8 -14 C -10 0 -9 12 -5 24 M 6 -16 C 8 -2 8 12 4 24 M -2 -24 C -3 -4 -2 10 0 28" fill="none" stroke="#5A2A10" stroke-opacity="0.45" stroke-width="1.6"/><ellipse cx="-7" cy="-10" rx="5" ry="10" fill="url(#gShine)"/></g>`;
    let pile = "";
    const rows = [[6, 300], [5, 262], [4, 226], [3, 192], [2, 162]];
    rows.forEach(([n, y], ri) => {
      for (let i = 0; i < n; i++) {
        const x = 200 + (i - (n - 1) / 2) * 50 + (r() * 12 - 6);
        pile += almond(x, y + r() * 8, r() * 360, 1 + (ri === 0 ? 0.05 : 0));
      }
    });
    return `<defs>${baseDefs}<radialGradient id="gAlmond" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#D99A5E"/><stop offset="0.6" stop-color="#A7612E"/><stop offset="1" stop-color="#6E3612"/></radialGradient></defs>
    ${groundShadow(200, 340, 165, 26)}
    ${leafShape(250, 170, -35, 1.1, "#4E8E36")}
    ${pile}${almond(80, 345, 70, 1)}${almond(330, 340, -60, 1)}`;
  },
  fruit(r) {
    let dimples = "";
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * 110;
      dimples += `<circle cx="${(185 + Math.cos(a) * d).toFixed(1)}" cy="${(200 + Math.sin(a) * d).toFixed(1)}" r="1.6" fill="#B84A00" opacity="0.35"/>`;
    }
    let drops = "";
    for (let i = 0; i < 9; i++) drops += `<ellipse cx="${(110 + r() * 160).toFixed(1)}" cy="${(120 + r() * 150).toFixed(1)}" rx="3.5" ry="5" fill="#fff" opacity="0.55"/>`;
    let segs = "";
    for (let i = 0; i < 10; i++) {
      const a1 = (i * Math.PI) / 5 + 0.06;
      const a2 = ((i + 1) * Math.PI) / 5 - 0.06;
      segs += `<path d="M 0 0 L ${(Math.cos(a1) * 50).toFixed(1)} ${(Math.sin(a1) * 50).toFixed(1)} A 50 50 0 0 1 ${(Math.cos(a2) * 50).toFixed(1)} ${(Math.sin(a2) * 50).toFixed(1)} Z" fill="url(#gPulp)"/>`;
    }
    return `<defs>${baseDefs}<radialGradient id="gOrange" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#FFC24A"/><stop offset="0.55" stop-color="#FF8A0A"/><stop offset="1" stop-color="#C24E00"/></radialGradient><radialGradient id="gPulp"><stop offset="0" stop-color="#FFE29A"/><stop offset="1" stop-color="#FFA21C"/></radialGradient></defs>
    ${groundShadow(200, 345, 150, 24)}
    ${leafShape(190, 90, -40, 1.4, "#2E8B3A")}
    <path d="M 186 92 C 190 70 196 60 204 50" fill="none" stroke="#5A3A1A" stroke-width="6" stroke-linecap="round"/>
    <circle cx="185" cy="200" r="120" fill="url(#gOrange)"/>${dimples}
    <ellipse cx="140" cy="150" rx="40" ry="26" fill="#fff" opacity="0.25" transform="rotate(-30 140 150)"/>
    ${drops}
    <g transform="translate(300 300)"><circle r="58" fill="#FF9A1A"/><circle r="54" fill="#FFF3D6"/>${segs}</g>`;
  },
  honey() {
    let comb = "";
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const x = 70 + col * 30 + (row % 2) * 15;
        const y = 290 + row * 26;
        comb += `<path transform="translate(${x} ${y})" d="M 0 -15 L 13 -7.5 L 13 7.5 L 0 15 L -13 7.5 L -13 -7.5 Z" fill="url(#gHoney)" stroke="#B8780A" stroke-width="2.5"/>`;
      }
    }
    return `<defs>${baseDefs}<linearGradient id="gHoney" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD25A"/><stop offset="1" stop-color="#E08A00"/></linearGradient></defs>
    ${groundShadow(200, 350, 160, 24)}
    <g transform="rotate(-35 240 160)"><rect x="228" y="20" width="24" height="170" rx="10" fill="#9A6A3A"/>
    <g fill="#C08A4E">${[0, 1, 2, 3, 4].map((i) => `<ellipse cx="240" cy="${190 + i * 16}" rx="${36 - Math.abs(i - 2) * 5}" ry="8"/>`).join("")}</g></g>
    <path d="M 286 222 C 292 260 278 290 284 330 C 286 344 300 344 300 330 C 302 300 296 262 300 222 Z" fill="url(#gHoney)"/>
    <ellipse cx="292" cy="340" rx="44" ry="10" fill="#F2A510"/>
    ${comb}`;
  },
  candy(r) {
    const loop = (x, y, s, c1, c2) => `<g transform="translate(${x} ${y}) scale(${s})"><circle r="26" fill="${c1}"/><circle r="10" fill="none"/><circle r="26" fill="url(#gShine)"/><circle r="9" fill="#fff" opacity="0.9"/><circle r="26" fill="none" stroke="${c2}" stroke-width="3"/></g>`;
    const berry = (x, y, a, s) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M 0 40 C -30 20 -36 -6 -28 -20 C -20 -32 20 -32 28 -20 C 36 -6 30 20 0 40 Z" fill="url(#gBerry)"/>${[0, 1, 2, 3, 4, 5, 6, 7].map(() => `<ellipse cx="${(r() * 40 - 20).toFixed(1)}" cy="${(r() * 44 - 16).toFixed(1)}" rx="1.6" ry="2.6" fill="#FFE58A"/>`).join("")}<path d="M -22 -24 L -8 -34 L 0 -24 L 8 -36 L 22 -24 L 6 -20 L 0 -28 L -6 -20 Z" fill="#3E9A3A"/></g>`;
    const colors = [["#FF6FA5", "#D8336F"], ["#FFD23F", "#E0A800"], ["#8E6BFF", "#5E3FD0"], ["#3DD6A0", "#1F9C70"], ["#FF8A3D", "#D8601A"]];
    let loops = "";
    for (let i = 0; i < 11; i++) {
      const [c1, c2] = colors[i % colors.length];
      loops += loop(70 + r() * 260, 90 + r() * 230, 0.8 + r() * 0.5, c1, c2);
    }
    return `<defs>${baseDefs}<radialGradient id="gBerry" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#FF5A6E"/><stop offset="1" stop-color="#B0102A"/></radialGradient></defs>
    ${groundShadow(200, 352, 160, 22, 0.35)}
    <path d="M 60 330 C 80 280 120 300 140 270 C 160 300 200 250 220 290 C 250 260 280 300 320 280 C 330 310 350 320 340 340 C 260 360 140 360 60 330 Z" fill="#FFFFFF"/>
    ${loops}${berry(120, 250, -20, 1.3)}${berry(270, 220, 25, 1.2)}`;
  },
  milk() {
    return `<defs>${baseDefs}<linearGradient id="gMilk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E4ECF4"/><stop offset="0.4" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D6E0EA"/></linearGradient></defs>
    ${groundShadow(200, 348, 150, 22)}
    <path d="M 60 250 C 70 180 110 210 120 160 C 130 200 150 130 170 170 C 190 110 210 160 230 120 C 250 170 270 130 280 180 C 300 150 320 210 340 250 C 300 280 100 280 60 250 Z" fill="url(#gMilk)"/>
    <circle cx="120" cy="140" r="9" fill="#fff"/><circle cx="235" cy="98" r="11" fill="#fff"/><circle cx="300" cy="150" r="7" fill="#fff"/>
    <path d="M 140 220 L 260 220 L 250 340 L 150 340 Z" fill="url(#gMilk)" stroke="#C9D6E2" stroke-width="2"/>
    <rect x="150" y="226" width="14" height="100" rx="7" fill="#fff" opacity="0.7"/>`;
  },
  beauty(r) {
    let petals = "";
    for (let i = 0; i < 7; i++) petals += `<ellipse cx="${(70 + r() * 260).toFixed(1)}" cy="${(320 + r() * 40).toFixed(1)}" rx="16" ry="10" transform="rotate(${(r() * 180).toFixed(0)} ${(70 + r() * 260).toFixed(1)} ${(320 + r() * 40).toFixed(1)})" fill="#F28CA8" opacity="0.9"/>`;
    return `<defs>${baseDefs}<linearGradient id="gBottle" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#E9E2DA"/><stop offset="0.35" stop-color="#FFFFFF"/><stop offset="1" stop-color="#CFC6BC"/></linearGradient><linearGradient id="gCap" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8A6A2A"/><stop offset="0.5" stop-color="#E8C877"/><stop offset="1" stop-color="#8A6A2A"/></linearGradient></defs>
    ${groundShadow(200, 348, 150, 22)}
    ${leafShape(230, 220, -60, 1.2, "#5E8E4A")}
    <rect x="140" y="120" width="120" height="220" rx="26" fill="url(#gBottle)"/>
    <rect x="170" y="70" width="60" height="56" rx="8" fill="url(#gCap)"/>
    <rect x="160" y="190" width="80" height="80" rx="6" fill="#F4EDE6" stroke="#C9B8A6"/>
    <rect x="152" y="132" width="12" height="190" rx="6" fill="#fff" opacity="0.6"/>
    ${petals}`;
  },
  generic(r) {
    let seeds = "";
    for (let i = 0; i < 8; i++) seeds += `<ellipse cx="${(80 + r() * 240).toFixed(1)}" cy="${(320 + r() * 40).toFixed(1)}" rx="6" ry="4" fill="#C98A48"/>`;
    return `<defs>${baseDefs}<radialGradient id="gBowlIn" cx="0.5" cy="0.3" r="0.8"><stop offset="0" stop-color="#F4E3C3"/><stop offset="1" stop-color="#C9A26B"/></radialGradient></defs>
    ${groundShadow(200, 345, 165, 26)}
    ${leafShape(230, 160, -40, 1.3, "#4E8E36")}${leafShape(170, 170, -140, 1.1, "#6AA83A")}
    ${woodBowl(`<ellipse cx="200" cy="228" rx="120" ry="16" fill="url(#gBowlIn)"/>`)}
    ${seeds}`;
  },
};

export const HERO_IDS = Object.keys(HERO_BUILDERS);

export function buildHeroSvg(heroId = "generic", seed = 1) {
  const build = HERO_BUILDERS[heroId] || HERO_BUILDERS.generic;
  const body = build(rnd(seed));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="800" height="800">${body}</svg>`;
}

export function buildHeroDataUrl(heroId, seed) {
  const svg = buildHeroSvg(heroId, seed);
  if (typeof Buffer !== "undefined") {
    return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ---------------------------------------------------------------------------
// PILES: a full rectangle packed with the product (peanut bag, coffee beans,
// chips...). Used as photo bands that bleed off the pack edges, like the
// Crispied peanuts and Chocolate Crunchy references. 600 x 300, no empty spots.
// ---------------------------------------------------------------------------
const PILE_DEFS = `
  <radialGradient id="gShine" cx="0.35" cy="0.3" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="gDate" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#B8622C"/><stop offset="0.55" stop-color="#6E2A0E"/><stop offset="1" stop-color="#3A1405"/></radialGradient>
  <radialGradient id="gBean" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#8A4A22"/><stop offset="0.6" stop-color="#4E220C"/><stop offset="1" stop-color="#2A0F03"/></radialGradient>
  <radialGradient id="gAlmond" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#E0A266"/><stop offset="0.6" stop-color="#B06A32"/><stop offset="1" stop-color="#6E3612"/></radialGradient>
  <linearGradient id="gChip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD15C"/><stop offset="0.55" stop-color="#F29A2E"/><stop offset="1" stop-color="#D8661A"/></linearGradient>
  <linearGradient id="gChili" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E5322A"/><stop offset="1" stop-color="#8E0F0B"/></linearGradient>
  <radialGradient id="gCookie" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#E9B46A"/><stop offset="0.7" stop-color="#C7843E"/><stop offset="1" stop-color="#9A5E26"/></radialGradient>
  <radialGradient id="gOrange" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#FFC24A"/><stop offset="0.55" stop-color="#FF8A0A"/><stop offset="1" stop-color="#C24E00"/></radialGradient>
  <linearGradient id="gHoney" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD25A"/><stop offset="1" stop-color="#E08A00"/></linearGradient>
  <linearGradient id="gChoc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7A3E1E"/><stop offset="0.5" stop-color="#4E220C"/><stop offset="1" stop-color="#2E1205"/></linearGradient>`;

const PILE_ITEMS = {
  dates: { bg: "#3A1405", size: 1, draw: (x, y, a, s) => dateFruit(x, y, a, s * 1.05, 0) },
  coffee: { bg: "#1E0C04", size: 0.62, draw: (x, y, a, s) => bean(x, y, a, s * 1.25) },
  chocolate: {
    bg: "#2A1205",
    size: 1,
    draw: (x, y, a, s) =>
      `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><rect x="-34" y="-24" width="68" height="48" rx="4" fill="url(#gChoc)"/><rect x="-30" y="-20" width="28" height="18" rx="3" fill="#5A2A10"/><rect x="2" y="-20" width="28" height="18" rx="3" fill="#5A2A10"/><rect x="-30" y="2" width="28" height="18" rx="3" fill="#4A200A"/><rect x="2" y="2" width="28" height="18" rx="3" fill="#4A200A"/></g>`,
  },
  nuts: {
    bg: "#6E3612",
    size: 0.85,
    draw: (x, y, a, s) =>
      `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><path d="M 0 -34 C 18 -20 24 0 22 14 C 20 28 10 34 0 34 C -10 34 -20 28 -22 14 C -24 0 -18 -20 0 -34 Z" fill="url(#gAlmond)"/><path d="M -6 -16 C -8 0 -7 12 -4 24 M 6 -16 C 8 -2 8 12 4 24" fill="none" stroke="#5A2A10" stroke-opacity="0.4" stroke-width="1.6"/><ellipse cx="-6" cy="-10" rx="5" ry="10" fill="url(#gShine)"/></g>`,
  },
  chips: {
    bg: "#D8661A",
    size: 1.3,
    draw: (x, y, a, s) =>
      `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s * 0.6})"><path d="M -60 50 C -30 -10 -8 -46 4 -66 C 22 -36 44 8 66 52 C 22 64 -18 64 -60 50 Z" fill="url(#gChip)" stroke="#B35A12" stroke-width="2"/><circle cx="-10" cy="20" r="3" fill="#B8320E" opacity="0.5"/><circle cx="14" cy="6" r="2.5" fill="#B8320E" opacity="0.5"/><circle cx="2" cy="34" r="2" fill="#B8320E" opacity="0.5"/></g>`,
  },
  cookies: {
    bg: "#8C5426",
    size: 1.4,
    draw: (x, y, a, s) =>
      `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s * 0.42})"><circle r="88" fill="#8C5426"/><circle r="84" fill="url(#gCookie)"/><path d="M -30 -20 l 10 12 l -14 2 z M 24 -34 l 9 11 l -13 2 z M 10 20 l 10 12 l -14 2 z M -44 26 l 8 10 l -12 2 z M 40 18 l 8 10 l -12 2 z" fill="#3A1A0A"/><circle r="84" fill="url(#gShine)" opacity="0.5"/></g>`,
  },
  spice: {
    bg: "#9A3A12",
    size: 1,
    draw: (x, y, a, s, k) =>
      k % 3 === 0
        ? chili(x, y, a, s * 0.75)
        : k % 3 === 1
          ? `<g transform="translate(${x} ${y}) scale(${s})"><path d="M 0 -26 L 7 -7 L 26 -8 L 10 4 L 16 24 L 0 12 L -16 24 L -10 4 L -26 -8 L -7 -7 Z" fill="#6B3415" stroke="#3E1A08" stroke-width="2" transform="rotate(${a})"/></g>`
          : `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})"><ellipse rx="10" ry="16" fill="#8DAA4E"/><path d="M 0 -14 L 0 14" stroke="#5E7A2E" stroke-width="1.5"/></g>`,
  },
  fruit: {
    bg: "#FF8A0A",
    size: 1.6,
    draw: (x, y, a, s) =>
      `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s * 0.55})"><circle r="58" fill="url(#gOrange)"/><circle r="50" fill="#FFF3D6"/>${Array.from({ length: 10 }, (_, i) => { const a1 = (i * Math.PI) / 5 + 0.07; const a2 = ((i + 1) * Math.PI) / 5 - 0.07; return `<path d="M 0 0 L ${(Math.cos(a1) * 46).toFixed(1)} ${(Math.sin(a1) * 46).toFixed(1)} A 46 46 0 0 1 ${(Math.cos(a2) * 46).toFixed(1)} ${(Math.sin(a2) * 46).toFixed(1)} Z" fill="#FFA21A"/>`; }).join("")}</g>`,
  },
  tea: { bg: "#2F5E22", size: 1, draw: (x, y, a, s, k) => leafShape(x - 40, y, a, s * 0.8, k % 2 ? "#4C8A2E" : "#6AA83A") },
  honey: {
    bg: "#B8780A",
    size: 0.7,
    draw: (x, y, a, s) =>
      `<path transform="translate(${x} ${y}) scale(${s * 1.6})" d="M 0 -15 L 13 -7.5 L 13 7.5 L 0 15 L -13 7.5 L -13 -7.5 Z" fill="url(#gHoney)" stroke="#9A6206" stroke-width="2"/>`,
  },
  candy: {
    bg: "#FF6FA5",
    size: 0.9,
    draw: (x, y, a, s, k) => {
      const c = ["#FF6FA5", "#FFD23F", "#8E6BFF", "#3DD6A0", "#FF8A3D"][k % 5];
      return `<g transform="translate(${x} ${y}) scale(${s})"><circle r="26" fill="${c}"/><circle r="26" fill="url(#gShine)"/><circle r="9" fill="#fff" opacity="0.9"/></g>`;
    },
  },
};
PILE_ITEMS.generic = PILE_ITEMS.nuts;
PILE_ITEMS.milk = PILE_ITEMS.cookies;
PILE_ITEMS.beauty = PILE_ITEMS.tea;

export function hasPile(heroId) {
  return Boolean(PILE_ITEMS[heroId]);
}

export function buildPileSvg(heroId = "generic", seed = 1) {
  const item = PILE_ITEMS[heroId] || PILE_ITEMS.generic;
  const r = rnd(seed + 99);
  const W = 600;
  const H = 300;
  const step = 52 * item.size;
  let back = "";
  let front = "";
  let k = 0;
  for (let y = -step * 0.3; y < H + step * 0.5; y += step * 0.62) {
    for (let x = -step * 0.4 + (Math.round(y / step) % 2) * step * 0.4; x < W + step * 0.5; x += step * 0.78) {
      const jx = x + (r() - 0.5) * step * 0.4;
      const jy = y + (r() - 0.5) * step * 0.3;
      const s = 0.9 + r() * 0.3;
      const piece = item.draw(jx.toFixed(1), jy.toFixed(1), Math.round(r() * 360), s, k++);
      if (r() > 0.5) front += piece;
      else back += `<g opacity="0.92">${piece}</g>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}"><defs>${PILE_DEFS}</defs><rect width="${W}" height="${H}" fill="${item.bg}"/>${back}<rect width="${W}" height="${H}" fill="#000" opacity="0.12"/>${front}</svg>`;
}

export function buildPileDataUrl(heroId, seed) {
  const svg = buildPileSvg(heroId, seed);
  if (typeof Buffer !== "undefined") {
    return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
