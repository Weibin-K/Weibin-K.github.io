/* =========================================================
   SCRIPT (hi! this file makes the page move)

   What is in here, top to bottom:
   1. Settings: the numbers you can change to tune the feel
   2. Page elements: the bits of the page this file uses
   3. Shared values: things that change while the page runs
   4. Setup: builds the stars, the name and the dust
   5. Update: works out where everything is, once per frame
   6. Draw: paints everything, once per frame
   7. Mouse, touch, scrolling and start-up

   TODO list (things still to do, most important first):
   - [ ] Test on a phone and on a small laptop screen
   - [ ] Test in Chrome, Firefox and Safari
   - [ ] Check the page still feels smooth on an older computer
   - [ ] Add a "reduce motion" option for people who get dizzy from moving things
   - [ ] Pause the animation when the browser tab is hidden (saves battery)
   ========================================================= */


/* ---------- 1. SETTINGS (change these to tune the feel) ---------- */
const STAR_COUNT = 200;            // how many linked stars there are
const DUST_COUNT = 100;            // how many faint background stars there are (they never move)
const PUSH_RADIUS = 260;           // how far your mouse pushes the name away (in pixels)
// Wafer colours for the name dots, from left to right: pink, violet, teal, green, then gold (thin-film sheen on a silicon wafer)
const DOT_GRADIENT = [[224, 96, 159], [139, 92, 246], [45, 212, 191], [74, 222, 128], [250, 204, 21]];
const NAME_STEP = 5;               // one dot every 5 pixels (a bigger number means fewer dots)
const AUTO_SCROLL_SPEED = 0.5;     // the slow scroll when the page first loads (pixels per frame)
const SECTION_START_SPEED = 120;   // how fast a menu scroll starts (pixels per second)
const SECTION_MAX_SPEED = 900;     // the fastest a menu scroll can get (pixels per second)
const SECTION_GROWTH = 400;        // every this many pixels ztravelled, the speed grows about 2.7 times
const UP_BOOST = 1.3;              // scrolling back up is a little faster
const HOLE_START = 0.15;           // the black hole appears after this fraction of the first screen
const HOLE_EASE = 0.025;           // how fast the black hole grows (smaller = slower)
const WARP_EASE = 0.04;            // how fast things get pulled in (smaller = slower)


/* ---------- 2. PAGE ELEMENTS ---------- */
const hero = document.getElementById('home');
const canvas = document.getElementById('stars');
const ctx = canvas.getContext('2d');
const subtitle = document.getElementById('subtitle');


/* ---------- 3. SHARED VALUES (these change while the page runs) ---------- */
let W = 0;                         // screen width
let H = 0;                         // screen height
let heroHeight = 0;                // height of the first screen (saved here so we do not ask the page every frame)
let hole = { x: 0, y: 0 };         // the centre of the black hole
let stars = [];                    // the linked stars
let dust = [];                     // the background stars
let dots = [];                     // the tiny dots that make up your name
let textBoxes = [];                // areas where the name and subtitle sit (stars stay out of these)
let lines = [];                    // every connection between two stars, as a pair: [star, star]

let warp = 0;                      // 0 = normal, 1 = fully pulled in
let heroPart = 1;                  // 1 on the first screens, fades to 0 further down the page
let holeGrow = 0;                  // 0 = no black hole, 1 = the hole covers the screen
let subtitleShow = 0;              // 0 = subtitle hidden, 1 = subtitle shown
let tint = 0;                      // colour shift that follows the mouse
let spinAngle = 0;                 // how far the name has turned
let spinVel = 0;                   // how fast the name is turning right now (it slows down slowly)
let lastScrollY = 0;               // where the page was scrolled to last frame
let spread = 0;                    // how far the name has spread out (0 = normal, 1 = fully spread)

let autoScrolling = false;         // no automatic scroll at the start: the page only moves when you scroll
let autoPos = 0;                   // how far the opening scroll has gone

let sectionTarget = null;          // where a menu click is heading (null = not moving)
let sectionStartY = 0;             // where the page was when that menu click began
let lastSectionTime = 0;           // the time of the last step of the menu scroll

const mouse = { x: 0, y: 0, on: false };   // on = true while the mouse is over the page
const tmp = { x: 0, y: 0 };                // a spare spot we reuse (saves making new objects every frame)


/* ---------- 4. SETUP (runs at the start, and again when the window is resized) ---------- */

// Keeps a number between a smallest and a biggest value
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// A slow on-and-off glow, from 0 to 1. It only sits at 0 for a short part of each cycle,
// so the stars are usually visible and only now and then go dark.
// The offset sets how rare the dark moments are: a bigger offset means darker moments are rarer.
function glimmer(x, offset = 0.9) {
  return clamp((Math.sin(x) + offset) / (1 + offset), 0, 1);
}

// Works out where a point is right now. Before you scroll it stays put. As you scroll
// (warp goes up), it swirls around the black hole and gets pulled in. The answer goes into "out".
function restingSpot(baseX, baseY, out) {
  const dx = baseX - hole.x;
  const dy = baseY - hole.y;
  const dist = Math.hypot(dx, dy);
  if (warp === 0 || dist < 1) {
    out.x = baseX;
    out.y = baseY;
    return out;
  }
  // The swirl: points spin around the hole as they are pulled in, like a whirlpool
  const angle = Math.atan2(dy, dx) + warp * (10 + 3000 / (dist + 80));
  const newDist = dist * (1 - Math.pow(warp, 1.5) * 0.97);   // the pull gets stronger later on
  out.x = hole.x + Math.cos(angle) * newDist;
  out.y = hole.y + Math.sin(angle) * newDist;
  return out;
}

// Is this point inside one of the text areas?
function inTextBox(x, y) {
  for (const b of textBoxes) {
    if (x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2) return true;
  }
  return false;
}

// A random spot on the screen that is not inside a text area
function randomSpotOutsideText() {
  let x = 0, y = 0, tries = 0;
  do {
    x = Math.random() * W;
    y = Math.random() * H;
    tries++;
  } while (inTextBox(x, y) && tries < 50);   // give up after 50 tries, so it never gets stuck
  return { x: x, y: y };
}

// A random spot that can be a little off the screen, so more stars come in from the sides
function outerSpot() {
  const padX = W * 0.25;
  const padY = H * 0.25;
  let x = 0, y = 0, tries = 0;
  do {
    x = -padX + Math.random() * (W + padX * 2);
    y = -padY + Math.random() * (H + padY * 2);
    tries++;
  } while (inTextBox(x, y) && tries < 50);
  return { x: x, y: y };
}

// Turns the name into tiny dots, one dot for each filled pixel of the letters
function sampleName(text, size, centreY) {
  // If the name would be wider than 90% of the screen, make the letters smaller
  const measurer = document.createElement('canvas').getContext('2d');
  measurer.font = `bold ${size}px Arial, Helvetica, sans-serif`;
  const measured = measurer.measureText(text).width;
  if (measured > W * 0.9) size *= (W * 0.9) / measured;

  // Draw the name on a hidden canvas, then check which pixels are filled in
  const shownWidth = Math.min(measured, W * 0.9);
  const off = document.createElement('canvas');
  off.width = Math.ceil(shownWidth) + 20;
  off.height = Math.ceil(size * 1.4);
  const o = off.getContext('2d');
  o.font = `bold ${size}px Arial, Helvetica, sans-serif`;
  o.textBaseline = 'middle';
  o.fillStyle = '#fff';
  o.fillText(text, 10, off.height / 2);
  const data = o.getImageData(0, 0, off.width, off.height).data;

  const left = (W - off.width) / 2;
  const top = centreY - off.height / 2;
  for (let y = 0; y < off.height; y += NAME_STEP) {
    for (let x = 0; x < off.width; x += NAME_STEP) {
      if (data[(y * off.width + x) * 4 + 3] > 128) {    // this pixel is part of a letter
        dots.push({
          rx: left + x - W / 2,          // position from the centre, used for the spin
          ry: top + y - centreY,
          cy: centreY,
          phase: Math.random() * Math.PI * 2,   // each dot glows at its own time
          homeX: left + x,
          homeY: top + y,
          pink: Math.random() < 0.12,    // a few dots are pink, like the star-forming spots in a galaxy
          px: 0, py: 0,                  // how far the mouse has pushed this dot
          vx: 0, vy: 0,                  // push speed of this dot
          state: 'home',                 // 'home' (in place), 'falling' (dropping away), 'gone' (faded out)
          alpha: 1,                      // fade level, used while falling
          away: false, awaySince: 0,     // whether the mouse has left this dot, and when
          fromX: 0, fromY: 0             // where the dot was when the mouse left, to return from
        });
      }
    }
  }
}

// Builds the name dots and places the subtitle, for the current screen size
// Picks a colour along the gradient. t is 0 at the left edge and 1 at the right edge.
function gradientColour(t) {
  const x = clamp(t, 0, 1) * (DOT_GRADIENT.length - 1);
  const i = Math.min(Math.floor(x), DOT_GRADIENT.length - 2);
  const f = x - i;
  const a = DOT_GRADIENT[i], b = DOT_GRADIENT[i + 1];
  const mix = k => Math.round(a[k] + (b[k] - a[k]) * f);
  return `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`;
}

// Smooth bell-shaped return curve. t runs from 0 to 1 (0 = mouse just left, 1 = one second later).
// It starts at 1, eases out smoothly, and reaches exactly 0 when t = 1.
function returnCurve(t) {
  const a = 4;
  return (Math.exp(-a * t * t) - Math.exp(-a)) / (1 - Math.exp(-a));
}

function buildText() {
  dots = [];
  const nameSize = Math.min(H * 0.12, W * 0.105, 130);
  const nameY = H * 0.3 + 120;           // the name sits fairly high on the screen
  sampleName('Kong Weibin', nameSize, nameY);
  for (const d of dots) d.colour = gradientColour(d.homeX / W);   // each dot takes its colour from its place across the screen

  const subtitleY = nameY + nameSize * 1.1;
  subtitle.style.top = `${subtitleY}px`;

  // Two areas the stars stay out of: one around the name, one around the subtitle
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const d of dots) {
    minX = Math.min(minX, d.homeX);
    minY = Math.min(minY, d.homeY);
    maxX = Math.max(maxX, d.homeX);
    maxY = Math.max(maxY, d.homeY);
  }
  const margin = 90;     // a wide empty space around the name, so the stars keep their distance
  textBoxes = [
    { x1: minX - margin, y1: minY - margin, x2: maxX + margin, y2: maxY + margin },
    { x1: W * 0.05, y1: subtitleY - 30, x2: W * 0.95, y2: subtitleY + 30 }
  ];
}

// Makes the linked stars and joins them into small constellations.
// Stars that are close together form a group, and each group gets a few lines.
function makeStars() {
  stars = [];
  for (let i = 0; i < STAR_COUNT; i++) {
    const spot = outerSpot();          // some stars start just off the screen
    stars.push({
      id: i,                             // a unique number, so each line is only drawn once
      homeX: spot.x, homeY: spot.y,      // where the star rests
      x: spot.x, y: spot.y,              // where the star is right now
      prevX: spot.x, prevY: spot.y,      // where it was last frame (used for the streak)
      size: 1.5 + Math.random() * 1.5,
      hue: Math.random() * 360,
      phase: Math.random() * Math.PI * 2,
      flow: 0.5 + Math.random() * 0.8,   // how fast this star's light glows (different for each star)
      tint: pickTint(),                  // most stars keep the blue sheen; some are gold, pink or white
      links: []                          // the stars this one is joined to
    });
  }

  // Build the groups. Each star that is not yet in a group starts one.
  const free = new Set(stars);
  for (const seed of stars) {
    if (!free.has(seed)) continue;
    free.delete(seed);

    // Each group has its own reach and size, so the lines come out different lengths
    const reach = 25 + Math.random() * 35;   // a group only gathers stars that are very close
    const extra = 2 + Math.floor(Math.random() * 4);  // gathers 2 to 5 more stars
    const left = [...free]
      .map(s => ({ star: s, d: Math.hypot(seed.homeX - s.homeX, seed.homeY - s.homeY) }))
      .filter(c => c.d < reach)
      .sort((p, q) => p.d - q.d)
      .slice(0, extra)
      .map(c => c.star);
    for (const s of left) free.delete(s);
    const members = [seed, ...left];

    // Join the group as a path: from each star, go to the nearest star not joined yet
    let current = seed;
    while (left.length > 0) {
      let best = 0;
      for (let i = 1; i < left.length; i++) {
        const dNow = Math.hypot(current.homeX - left[i].homeX, current.homeY - left[i].homeY);
        const dBest = Math.hypot(current.homeX - left[best].homeX, current.homeY - left[best].homeY);
        if (dNow < dBest) best = i;
      }
      const next = left.splice(best, 1)[0];
      current.links.push(next);
      next.links.push(current);
      current = next;
    }

    // Join many of the stars in the group to each other, so each star gets several lines
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const p = members[i];
        const q = members[j];
        const close = Math.hypot(p.homeX - q.homeX, p.homeY - q.homeY) < 70;
        if (close && !p.links.includes(q) && Math.random() < 0.75) {
          p.links.push(q);
          q.links.push(p);
        }
      }
    }

    // Usually add one more random join inside the group, so the shapes are less regular
    if (members.length > 2 && Math.random() < 0.9) {
      const p = members[Math.floor(Math.random() * members.length)];
      const q = members[Math.floor(Math.random() * members.length)];
      if (p !== q && !p.links.includes(q) && Math.hypot(p.homeX - q.homeX, p.homeY - q.homeY) < 70) {
        p.links.push(q);
        q.links.push(p);
      }
    }
  }

  // Collect every connection once (only when the lower id comes first), then shuffle them
  lines = [];
  for (const s of stars) {
    for (const l of s.links) {
      if (l.id > s.id) lines.push([s, l]);
    }
  }
  for (let i = lines.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [lines[i], lines[j]] = [lines[j], lines[i]];
  }
}

// Colours for some stars: most keep the usual blue sheen, and a few are gold, pink, pale blue or white
const TINTS = [
  null, null, null, null,            // most stars: no tint
  { h: 45, s: 90, l: 82 },           // warm gold
  { h: 335, s: 85, l: 84 },          // soft pink
  { h: 210, s: 60, l: 92 },          // pale blue
  { h: 0, s: 0, l: 100 }             // white
];
function pickTint() {
  return TINTS[Math.floor(Math.random() * TINTS.length)];
}

// Three depth layers for the background stars. Far stars are small and dim and move slowly when you scroll;
// near stars are bigger, brighter and move fastest. That gap is what makes the sky look deep.
const DUST_LAYERS = [
  { speed: 0.12, size: 0.5, alpha: 0.35 },   // far
  { speed: 0.3, size: 0.9, alpha: 0.6 },     // middle
  { speed: 0.6, size: 1.4, alpha: 0.9 }      // near
];

// A soft glow drawn once and reused, so the glows cost one quick draw instead of a new gradient every frame
const glowCache = new Map();
function glowSprite(h, s, l) {
  const hh = Math.round(h / 8) * 8;                  // a few colour steps are enough, and keep the cache small
  const key = `${hh}-${s}-${l}`;
  if (glowCache.has(key)) return glowCache.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `hsla(${hh}, ${s}%, ${l}%, 1)`);
  grad.addColorStop(0.25, `hsla(${hh}, ${s}%, ${l}%, 0.45)`);
  grad.addColorStop(1, `hsla(${hh}, ${s}%, ${l}%, 0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowCache.set(key, c);
  return c;
}

// Makes the background stars. Each one belongs to a depth layer and twinkles at its own pace.
function makeDust() {
  dust = [];
  for (let i = 0; i < DUST_COUNT; i++) {
    const spot = randomSpotOutsideText();
    const layer = DUST_LAYERS[Math.floor(Math.random() * DUST_LAYERS.length)];
    dust.push({
      x: spot.x, y: spot.y,
      layer,
      size: layer.size * (0.7 + Math.random() * 0.6),
      phase: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.6 + Math.random() * 1.6,   // each star has its own twinkle speed
      tint: Math.random() < 0.25 ? pickTint() : null
    });
  }
}

// Sets the canvas size and builds everything again
function resize() {
  const dpr = window.devicePixelRatio || 1;   // keeps the picture sharp on high-resolution screens
  W = window.innerWidth;
  H = window.innerHeight;
  heroHeight = hero.offsetHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  hole = { x: W / 2, y: H * 0.5 };

  buildText();        // first, so the stars know where to keep out
  makeStars();
  makeDust();
}


/* ---------- 5. UPDATE (works out positions, runs every frame) ---------- */
function update(now) {
  const scrollY = window.scrollY;
  const growEnd = heroHeight * 2;             // the black hole takes two screens to fully grow

  // The first screens are "the hero". Further down, the star effects fade away.
  // The star effects start fading one screen earlier, so the space background shows sooner
  const fadeStart = heroHeight * 1;
  const pastHero = clamp((scrollY - fadeStart) / (heroHeight * 0.5), 0, 1);
  heroPart = 1 - pastHero;

  // Pulling in eases toward where the scroll is, so it moves smoothly
  warp += (clamp(scrollY / heroHeight, 0, 1) * heroPart - warp) * WARP_EASE;

  // The black hole stays hidden while the page scrolls by itself, and grows once you scroll
  const holeTarget = autoScrolling
    ? 0
    : clamp((scrollY - heroHeight * HOLE_START) / (growEnd - heroHeight * HOLE_START), 0, 1);
  holeGrow += (holeTarget - holeGrow) * HOLE_EASE;

  // The subtitle drifts up and fades quickly as you scroll, and fades back in once you stop
  const settled = warp < 0.02 && heroPart >= 1;
  subtitleShow += ((settled ? 1 : 0) - subtitleShow) * (settled ? 0.02 : 0.3);
  subtitle.style.transform = `translateY(calc(-50% - ${warp * 160}px))`;
  subtitle.style.opacity = subtitleShow;

  // The colour follows your mouse from left to right
  tint += ((mouse.on ? (mouse.x / W) * 360 : 0) - tint) * 0.08;

  // Linked stars: only the scroll moves them. They do not react to the mouse.
  for (const s of stars) {
    s.prevX = s.x;
    s.prevY = s.y;
    restingSpot(s.homeX, s.homeY, s);
  }

  // The name: it turns with the scroll, gets pulled in, and scatters away from the mouse.
  // The spin has a little resistance: scrolling pushes it, and it keeps turning for a while after you stop.
  const scrollChange = scrollY - lastScrollY;
  lastScrollY = scrollY;

  // While you scroll, the name spreads outward. It springs out quickly and settles back slowly.
  const scrollSpeed = Math.min(1, Math.abs(scrollChange) / 12);
  spread += (scrollSpeed - spread) * (scrollSpeed > spread ? 0.2 : 0.05);
  if (scrollChange < 0 || scrollY < 5) {
    // Scrolling back up (or at the top): the name quickly turns back to straight.
    // The galaxy curl only lines up when the spin is exactly 0, so the target is 0
    const straight = 0;
    spinAngle += (straight - spinAngle) * 0.1;
    spinVel = 0;
  } else {
    spinVel = spinVel * 0.993 + scrollChange * 0.00003;   // 0.993 means it slowly loses speed each frame
    spinAngle += spinVel;
  }
  const spin = spinAngle;
  for (const d of dots) {
    // Like a galaxy: dots near the middle turn more than dots on the outside,
    // so the name curls into spiral arms as it spins
    const R = Math.hypot(d.rx, d.ry);
    const twist = spin * (1 + 2 * Math.exp(-R / 120));
    const cosA = Math.cos(twist);
    const sinA = Math.sin(twist);
    d.homeX = W / 2 + d.rx * cosA - d.ry * sinA;   // turn the dot around the centre
    d.homeY = d.cy + d.rx * sinA + d.ry * cosA;
    restingSpot(d.homeX, d.homeY, tmp);

    // Spread the dot away from the middle of the name. This is done after the pull toward
    // the black hole, so the spreading is not cancelled out by it.
    const k = 1 + 0.35 * spread;
    tmp.x = W / 2 + (tmp.x - W / 2) * k;
    tmp.y = d.cy + (tmp.y - d.cy) * k;

    const mouseAway = !mouse.on || Math.hypot(tmp.x - mouse.x, tmp.y - mouse.y) > PUSH_RADIUS;
    if (mouseAway) {
      // The mouse has left: the dot glides back home over about two seconds, on a smooth bell-shaped curve
      if (!d.away) { d.away = true; d.awaySince = now; d.fromX = d.px; d.fromY = d.py; }
      const t = Math.min(1, (now - d.awaySince) / 2000);   // two seconds to return home
      d.px = d.fromX * returnCurve(t);
      d.py = d.fromY * returnCurve(t);
      d.vx = 0; d.vy = 0;
    } else {
      // Magnet: dots near the mouse are pushed away, and a soft spring pulls them back when it is calm
      d.away = false;
      if (mouse.on) {
        const dx = tmp.x + d.px - mouse.x;
        const dy = tmp.y + d.py - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist < PUSH_RADIUS && dist > 0.1) {
          // Gaussian falloff: the strongest push is right at the mouse, and it fades in a smooth bell shape
          const sigma = PUSH_RADIUS * 0.4;
          const strength = Math.exp(-0.5 * (dist / sigma) * (dist / sigma));
          d.vx += (dx / dist) * strength * 0.5;   // gentler push, so the repel moves more slowly
          d.vy += (dy / dist) * strength * 0.5;
        }
      }
      d.vx += -d.px * 0.0025;  // spring: a very weak pull back home, so the dot can travel much further
      d.vy += -d.py * 0.0025;
      d.vx *= 0.92;            // friction
      d.vy *= 0.92;
      d.px += d.vx;
      d.py += d.vy;
    }
    d.x = clamp(tmp.x + d.px, 4, W - 4);
    d.y = clamp(tmp.y + d.py, 4, H - 4);
  }
}


/* ---------- 6. DRAW (paints one frame, runs every frame) ---------- */

// The background stars: they move up with the scroll at their own depth, and twinkle
function drawDust(t) {
  const scrollY = window.scrollY;
  for (const s of dust) {
    // Each layer moves at its own speed, and a star that leaves the top comes back in at the bottom
    const y = ((s.y - scrollY * s.layer.speed) % H + H) % H;
    const twinkle = glimmer(t * s.twinkleSpeed + s.phase);     // 0 to 1
    const a = s.layer.alpha * (0.2 + 0.8 * twinkle);          // pulses between faint and full

    const col = s.tint;
    ctx.fillStyle = col ? `hsla(${col.h}, ${col.s}%, ${col.l}%, ${a})` : `rgba(255, 255, 255, ${a})`;
    ctx.fillRect(s.x, y, s.size, s.size);

    // Only the near stars get a glow, and only when they are at their brightest
    if (s.layer === DUST_LAYERS[DUST_LAYERS.length - 1] && twinkle > 0.5) {
      const r = s.size * 4;
      const c = col || { h: 220, s: 40, l: 95 };
      ctx.globalAlpha = 0.35 * a;
      ctx.drawImage(glowSprite(c.h, c.s, c.l), s.x + s.size / 2 - r, y + s.size / 2 - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    }
  }
}

// The black hole's glow, its purple halo and the spinning orange disk
function drawHole(radius, t) {
  ctx.save();
  ctx.translate(hole.x, hole.y);
  ctx.rotate(t * 1.2);
  ctx.scale(1, 0.28);                        // squash it, so the disk looks flat
  const disk = ctx.createRadialGradient(0, 0, radius * 1.1, 0, 0, radius * 2.6);
  disk.addColorStop(0, `rgba(255, 190, 90, ${0.7 * warp})`);
  disk.addColorStop(0.4, `rgba(255, 90, 170, ${0.4 * warp})`);
  disk.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = disk;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const halo = ctx.createRadialGradient(hole.x, hole.y, radius, hole.x, hole.y, radius * 6);   // the big purple glow
  halo.addColorStop(0, `rgba(180, 120, 255, ${0.35 * warp})`);
  halo.addColorStop(0.3, `rgba(90, 60, 200, ${0.15 * warp})`);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, radius * 6, 0, Math.PI * 2);
  ctx.fill();
}

// A distance from the hole's centre that changes with the angle. This makes the ring
// a little wobbly instead of a perfect circle, with a slightly flatter side that slowly moves.
function ringRadius(radius, angle, t, scale) {
  const wobble = 1 + 0.05 * Math.sin(2 * angle + t * 0.4) + 0.03 * Math.sin(3 * angle - t * 0.3);
  const flat = 0.04 * Math.tanh(3 * Math.sin(angle - t * 0.2));   // the flatter part
  return radius * scale * (wobble + flat);
}

// The black core, with a double white ring around its edge
function drawCore(radius, t) {
  ctx.globalAlpha = heroPart;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, radius, 0, Math.PI * 2);
  ctx.fill();

  // The thin inner ring, with a soft glow
  ctx.save();
  ctx.shadowColor = 'rgba(255, 190, 110, 1)';
  ctx.shadowBlur = 36;
  ctx.strokeStyle = 'rgba(255, 230, 190, 1)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(hole.x, hole.y, radius * 1.1, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // The outer ring: a thicker band, bright on its inner edge and fading outward
  const steps = 72;                          // how many points go around the ring
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {         // go around the outer edge
    const a = (i / steps) * Math.PI * 2;
    const r = ringRadius(radius, a, t, 1.45);
    const x = hole.x + Math.cos(a) * r;
    const y = hole.y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {         // come back around the inner edge
    const a = (i / steps) * Math.PI * 2;
    const r = ringRadius(radius, a, t, 1.2);
    ctx.lineTo(hole.x + Math.cos(a) * r, hole.y + Math.sin(a) * r);
  }
  ctx.closePath();
  const band = ctx.createRadialGradient(hole.x, hole.y, radius * 1.2, hole.x, hole.y, radius * 1.45);
  band.addColorStop(0, 'rgba(255, 245, 230, 0.95)');
  band.addColorStop(1, 'rgba(255, 230, 190, 0)');
  ctx.fillStyle = band;
  ctx.shadowColor = 'rgba(255, 210, 150, 1)';
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.globalAlpha = 1;
}

// A number between 0 and 1 that is always the same for the same input.
// We use it to pick a "random" line for each turn, and it does not change between frames.
function randomFromNumber(n) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// Lines between stars. Only one line glows at a time, and it fades in and out smoothly.
function drawLines(radius, t) {
  if (lines.length === 0) return;

  // Each turn lasts LINE_TIME seconds. Every turn picks a random line.
  const LINE_TIME = 3;
  const slot = t / LINE_TIME;
  const index = Math.floor(randomFromNumber(Math.floor(slot)) * lines.length);
  const [a, b] = lines[index];
  const along = slot - Math.floor(slot);              // 0 to 1 through this turn
  const lit = Math.pow(Math.sin(along * Math.PI), 2) * 0.6;   // starts dark, peaks at 60%, goes dark again

  if (lit < 0.02) return;
  if (Math.hypot(a.x - hole.x, a.y - hole.y) < radius) return;   // no lines inside the black hole

  // A soft wide glow first...
  ctx.lineWidth = 2 + lit * 2;
  ctx.strokeStyle = `rgba(160, 210, 255, ${lit * 0.25})`;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // ...then a thin bright line on top
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgba(255, 255, 255, ${lit * 0.7})`;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

// The linked stars: they pulse, glow, and fade as they get close to the black hole
function drawStars(radius, t) {
  for (const s of stars) {
    const dist = Math.hypot(s.x - hole.x, s.y - hole.y);
    const fade = warp > 0 ? clamp((dist - radius * 0.9) / (radius * 0.8), 0, 1) : 1;
    if (fade <= 0) continue;

    const pulse = 1 + 0.3 * Math.sin(t * 1 + s.phase);
    const size = s.size * pulse * (0.4 + 0.6 * fade);

    // The colour drifts over time, and stars near the mouse shift a bit more
    const near = mouse.on
      ? Math.max(0, 1 - Math.hypot(s.x - mouse.x, s.y - mouse.y) / (PUSH_RADIUS * 2))
      : 0;
    // Semiconductor-style sheen: the colour stays in the blue, teal and violet range, like a chip's glass side
    const hue = 190 + ((s.hue + t * 10 + near * 60) % 120);

    // A little streak behind the star while it is being pulled in
    const streak = Math.hypot(s.x - s.prevX, s.y - s.prevY);
    if (warp > 0.02 && streak > 0.5 && streak < 60) {
      ctx.strokeStyle = `hsla(${hue}, 80%, 80%, ${Math.min(0.8, streak / 20) * fade})`;
      ctx.lineWidth = size * 0.8;
      ctx.beginPath();
      ctx.moveTo(s.prevX, s.prevY);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }

    // The star's brightness rises and falls, and it can go dark for a moment
    const bright = glimmer(t * s.flow + s.phase);
    if (bright * fade < 0.01) continue;

    // Tinted stars use their own colour; the rest keep the drifting blue sheen
    const tint = s.tint;
    const glowH = tint ? tint.h : hue, glowS = tint ? tint.s : 85;
    const midH = tint ? tint.h : hue, midS = tint ? tint.s : 75, midL = tint ? tint.l : 80;

    // The soft glow: a pre-drawn sprite, so it costs one quick draw
    const r = size * 6;
    ctx.globalAlpha = 0.5 * fade * bright;
    ctx.drawImage(glowSprite(glowH, glowS, 70), s.x - r, s.y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;

    // The bright middle
    ctx.fillStyle = `hsla(${midH}, ${midS}%, ${midL}%, ${0.8 * fade * bright})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, size, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The name: tiny white dots with a soft grey glow. They fade as they fall into the black hole.
function drawDots(radius, t) {
  if (heroPart <= 0) return;   // once you have scrolled past the first screens, the name is gone
  for (const d of dots) {
    if (d.state === 'gone') continue;   // faded out, waiting for the mouse to bring it back
    const dist = Math.hypot(d.x - hole.x, d.y - hole.y);
    const fade = (warp > 0 ? clamp((dist - radius * 0.9) / (radius * 0.8), 0, 1) : 1) * heroPart * d.alpha;
    if (fade <= 0) continue;

    const bright = glimmer(t * 1.5 + d.phase, 0.95);   // still twinkles, goes dark now and then
    if (bright * fade < 0.01) continue;

    ctx.globalAlpha = fade * bright;
    ctx.fillStyle = d.colour;
    // Whole-pixel squares with no glow, so every dot has a sharp edge
    const x = Math.round(d.x) - 2;
    const y = Math.round(d.y) - 2;
    ctx.fillRect(x, y, 4, 4);
  }
  ctx.globalAlpha = 1;
}

// Paints one full frame, in layers from the back to the front
function draw(now) {
  const t = now / 1000;                                             // time in seconds
  const radius = Math.hypot(W, H) * Math.pow(holeGrow, 1.5);       // starts at zero, grows slowly then faster

  ctx.clearRect(0, 0, W, H);
  drawDust(t);
  if (holeGrow > 0) drawHole(radius, t);
  drawLines(radius, t);
  drawStars(radius, t);
  drawDots(radius, t);
  if (radius >= 1 && heroPart > 0) drawCore(radius, t);
}

// The animation loop: update everything, paint it, then do it again on the next frame
function loop(now) {
  update(now);
  draw(now);
  requestAnimationFrame(loop);
}


/* ---------- 7. MOUSE, TOUCH, SCROLLING AND START-UP ---------- */

// The canvas covers the whole screen at position 0,0, so mouse positions match canvas positions
window.addEventListener('mousemove', e => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.on = true;
  stopAutoScroll();
});
document.addEventListener('mouseleave', () => { mouse.on = false; });
window.addEventListener('touchmove', e => {
  mouse.x = e.touches[0].clientX;
  mouse.y = e.touches[0].clientY;
  mouse.on = true;
  stopAutoScroll();
}, { passive: true });
window.addEventListener('touchend', () => { mouse.on = false; });

// Stops the slow opening scroll, once you start using the page
function stopAutoScroll() {
  autoScrolling = false;
}

// You take over the page: stop the opening scroll AND any menu scroll that is moving
function takeOver() {
  autoScrolling = false;
  sectionTarget = null;
}
window.addEventListener('wheel', takeOver, { passive: true });        // rolling the wheel
window.addEventListener('touchstart', takeOver, { passive: true });   // touching the screen
window.addEventListener('keydown', takeOver, { passive: true });       // pressing a key (arrows, Page Down, space)

// Any mouse click (including the scroll wheel button) also takes over.
// A click on a menu link still works: its click runs after this, and starts the scroll again.
window.addEventListener('mousedown', e => {
  if (e.button === 1) e.preventDefault();   // stops the browser's own middle-click scrolling too
  takeOver();
});

// The slow scroll on load, until you take over
function autoScrollStep() {
  if (!autoScrolling) return;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  autoPos = Math.min(maxScroll, autoPos + AUTO_SCROLL_SPEED);
  window.scrollTo(0, autoPos);
  if (autoPos >= maxScroll) {
    autoScrolling = false;
  } else {
    requestAnimationFrame(autoScrollStep);
  }
}

// Clicking a menu link scrolls to that section at a steady speed, in either direction.
// It starts slowly and speeds up. A new click just changes where it is heading.
function scrollToSection(target) {
  stopAutoScroll();
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const wasMoving = sectionTarget !== null;
  sectionTarget = Math.min(maxScroll, target.getBoundingClientRect().top + window.scrollY);
  if (!wasMoving) {                        // only start one loop; a new click just moves the target
    lastSectionTime = 0;
    sectionStartY = window.scrollY;
    requestAnimationFrame(sectionStep);
  }
}

// One step of the menu scroll. It runs once per frame until the section is reached.
function sectionStep(now) {
  if (sectionTarget === null) return;
  // The time since the last frame (capped), so the speed feels the same on any screen
  const elapsed = lastSectionTime ? Math.min(now - lastSectionTime, 50) : 16;
  lastSectionTime = now;

  const current = window.scrollY;
  const gap = sectionTarget - current;
  // The speed grows with the distance travelled (not with time),
  // and slows gently as it nears the section, so it arrives softly
  const moved = Math.abs(current - sectionStartY);
  const grown = Math.min(SECTION_MAX_SPEED, SECTION_START_SPEED * Math.exp(moved / SECTION_GROWTH));
  const arrive = Math.min(1, Math.abs(gap) / 300);   // 1 when far away, falls toward 0 near the section
  const speed = grown * (0.15 + 0.85 * arrive) * (gap < 0 ? UP_BOOST : 1);
  const step = speed * elapsed / 1000;

  if (Math.abs(gap) <= step) {
    window.scrollTo(0, sectionTarget);   // close enough: land exactly on the section
    sectionTarget = null;
    return;
  }
  window.scrollTo(0, current + Math.sign(gap) * step);
  requestAnimationFrame(sectionStep);
}

// Every link that points to a section on this page uses the steady scroll
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', e => {
    const target = document.querySelector(link.getAttribute('href'));
    if (!target) return;
    e.preventDefault();
    scrollToSection(target);
  });
});


// Press R to shuffle the stars and their light into a new random layout
window.addEventListener('keydown', e => {
  if (e.key === 'r' || e.key === 'R') makeStars();
});


/* ---------- START ---------- */
window.addEventListener('resize', resize);
resize();
requestAnimationFrame(autoScrollStep);
requestAnimationFrame(loop);
