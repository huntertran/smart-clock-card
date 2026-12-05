/* smart-clock-card v2.7.0 (Chrome 74 safe) — smart-display clock face for Home Assistant on small screens
 * (built on a Lenovo Smart Clock 2, 800x480). Clock + date + temperature over a live, canvas-drawn sky: real sun
 * and moon positions, moon phase, twinkling stars, drifting clouds, rain, lightning, snow and fog. Each text block
 * turns dark on a bright sky and light on a dark one. Swipe right for a camera, left for the weather page.
 * https://github.com/huntertran/smart-clock-card
 *
 * All options can be set in the card's visual editor. YAML:
 *   type: custom:smart-clock-card
 *   weather: weather.home               (required; sky and condition, plus current readings without a station)
 *   forecast: weather.home              (optional; enables the weather page, swipe right-to-left from the clock)
 *   camera: camera.front_door           (optional; enables the camera page, swipe left-to-right)
 *
 *   Appearance
 *   layout: classic | header | footer | stack | diagonal
 *                                       (classic = weather / time / date / condition stacked; the others pin the
 *                                        weather and date to the edges and give the time more room)
 *   time_format: auto | 12 | 24         (auto = the user's Home Assistant setting)
 *   show_ampm: false                    (12-hour clock: show AM/PM after the time)
 *   time_scale: 0.62                    (time height as a fraction of the screen, before the width cap; classic 0.55)
 *   font_family: system-ui, sans-serif  (CSS font-family for the whole card)
 *   time_weight: 500                    (font weight of the time)
 *   time_halo: 0.6                      (soft glow behind the time, 0-1: dark under white digits, light under dark; 0 = off)
 *   time_halo_blur: 6                   (glow radius in vh)
 *
 *   Local weather station (optional). Each reading set here replaces the weather entity's for current conditions
 *   while it is fresh; the sky (sun, clouds, snow, fog, lightning) always comes from the weather entity.
 *   temperature / feels_like / humidity / wind_speed / pressure: sensor.x
 *   rain_rate: sensor.x                 (rain rate in mm/h: > 0 = rainy, >= 7.6 = pouring)
 *   last_rain: sensor.x                 (last-rain timestamp: rain within rain_window = rainy)
 *   rain_today: sensor.x                (shown on the weather page)
 *   rain_window: 15                     (minutes)
 *   stale_minutes: 20                   (readings older than this are ignored and the weather entity is used)
 *   feels_like_icon: mdi:human-handsdown
 *
 *   Camera
 *   show_camera_on: binary_sensor.x     (slide to the camera when it turns on, e.g. a doorbell or person sensor)
 *   camera_timeout: 60                  (seconds before sliding back to the clock; 0 = never)
 *   show_camera_name: false             (true = show camera_name over the stream)
 *   camera_name: Front door
 *   camera_aspect: 1.3333               (width/height of the stream)
 *
 *   Weather page
 *   forecast_days: 7
 *   forecast_timeout: 60                (seconds before sliding back to the clock; 0 = never)
 *
 *   Weather alerts (pill at the top of the clock face, most severe first)
 *   alerts: off | environment_canada | entity
 *                                       (environment_canada reads api.weather.gc.ca for HA's home location;
 *                                        entity shows the alert_entities that are active; true = environment_canada)
 *   alert_entities: [binary_sensor.x, sensor.y]
 *                                       (active when on, or a number above 0, or any other non-empty text state;
 *                                        text from the event / headline / title attribute, colour from severity /
 *                                        awareness_level; an Alerts / alerts list attribute gives one pill each)
 *   alerts_refresh: 600                 (seconds between Environment Canada checks)
 *   alerts_latitude / alerts_longitude  (override HA's home location for Environment Canada)
 *
 *   Performance
 *   animations: true                    (false = redraw the sky once a minute)
 *   fps: 30                             (animation frame cap)
 *   render_scale: 1                     (canvas pixels per CSS pixel, capped by devicePixelRatio)
 *
 *   fullscreen: auto | true | false     (auto = cover HA's header on screens up to 1024x640)
 *   sun: sun.sun                        (used only when HA has no latitude/longitude)
 */
(() => {
  const TAG = "smart-clock-card";
  if (customElements.get(TAG)) return;

  // HA weather state -> [icon, scene]
  const COND = {
    "clear-night": ["mdi:weather-night", "clear"],
    cloudy: ["mdi:weather-cloudy", "clouds"],
    exceptional: ["mdi:alert-circle-outline", "clouds"],
    fog: ["mdi:weather-fog", "fog"],
    hail: ["mdi:weather-hail", "snow"],
    lightning: ["mdi:weather-lightning", "storm"],
    "lightning-rainy": ["mdi:weather-lightning-rainy", "storm"],
    partlycloudy: ["mdi:weather-partly-cloudy", "partly"],
    pouring: ["mdi:weather-pouring", "pouring"],
    rainy: ["mdi:weather-rainy", "rain"],
    snowy: ["mdi:weather-snowy", "snow"],
    "snowy-rainy": ["mdi:weather-snowy-rainy", "snow"],
    sunny: ["mdi:weather-sunny", "clear"],
    windy: ["mdi:weather-windy", "partly"],
    "windy-variant": ["mdi:weather-windy-variant", "clouds"],
  };
  const NIGHT_ICON = { sunny: "mdi:weather-night", partlycloudy: "mdi:weather-night-partly-cloudy" };
  const LAYOUTS = ["classic", "header", "footer", "stack", "diagonal"];

  /* ================= sky engine ================= */
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; }; }
  function mk(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; }
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const css = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a == null ? 1 : a})`;
  // DOM writes only on change: HA sends hass for every state change in the house, and an unchanged write still
  // costs a relayout and repaint (worst mid-swipe on a slow screen)
  const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };
  const setAttr = (el, k, v) => { if (el.getAttribute(k) !== v) el.setAttribute(k, v); };

  // sky colours (top, middle, horizon) by sun elevation
  const SKY = [[-90, "#020309", "#04070f", "#070c1a"], [-18, "#020309", "#060a17", "#0b1328"], [-11, "#070b1f", "#131a3d", "#2a2c58"],
    [-5, "#111b42", "#333a72", "#9a5878"], [-1, "#23366c", "#6a5f98", "#ec7f55"], [3, "#3560a6", "#8aa2cc", "#f5a874"],
    [9, "#2c6cbe", "#7aaee2", "#f2d2a4"], [22, "#1d62c4", "#5a9de0", "#b6dbf5"], [90, "#1859c0", "#4b93dc", "#a6d2f4"]];
  // [greyness, brightness] per weather
  const TINT = { clear: [0, 1], partly: [0.15, 0.98], clouds: [0.45, 0.93], rain: [0.72, 0.68], storm: [0.82, 0.48], snow: [0.62, 1.02], fog: [0.78, 1.06] };
  function skyCols(el, cond) {
    let i = 0; while (i < SKY.length - 2 && el > SKY[i + 1][0]) i++;
    const a = SKY[i], b = SKY[i + 1], t = clamp((el - a[0]) / (b[0] - a[0]), 0, 1), k = TINT[cond] || TINT.clear;
    return [1, 2, 3].map((j) => { const c = mixc(hex(a[j]), hex(b[j]), t), g = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * k[1]; return mixc(c, [g, g, g * 1.04], k[0]); });
  }
  function drawSky(c, st, e, cond) {
    const key = e.W + "x" + e.H + ":" + Math.round(e.el * 2) + ":" + cond;
    if (st.key !== key) {
      st.key = key; const cv = st.cv || (st.cv = mk(e.W, e.H)); cv.width = e.W; cv.height = e.H;
      const g = cv.getContext("2d"), cols = skyCols(e.el, cond), gr = g.createLinearGradient(0, 0, 0, e.H);
      gr.addColorStop(0, css(cols[0])); gr.addColorStop(0.55, css(cols[1])); gr.addColorStop(1, css(cols[2]));
      g.fillStyle = gr; g.fillRect(0, 0, e.W, e.H);
    }
    c.drawImage(st.cv, 0, 0);
  }

  // ---- astronomy. d = days since J2000.0, RA in degrees, declination in radians ----
  const R = Math.PI / 180, j2k = (ms) => ms / 864e5 + 2440587.5 - 2451545;
  // equatorial -> local elevation / azimuth in degrees (azimuth from north through east)
  function horizon(d, lat, lon, RA, dec) {
    const GMST = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24, H = ((GMST * 15 + lon - RA) % 360 + 540) % 360 - 180, la = lat * R, h = H * R;
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(h));
    const az = Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(h));
    return { el: el / R, az: (az / R + 360) % 360 };
  }
  // NOAA-style sun: ecliptic longitude L (degrees), RA, declination
  function sunEq(d) {
    const g = (357.529 + 0.98560028 * d) % 360, q = (280.459 + 0.98564736 * d) % 360;
    const L = (q + 1.915 * Math.sin(g * R) + 0.02 * Math.sin(2 * g * R)) % 360, ob = 23.439 - 3.6e-7 * d;
    return { L, RA: Math.atan2(Math.cos(ob * R) * Math.sin(L * R), Math.cos(L * R)) / R, dec: Math.asin(Math.sin(ob * R) * Math.sin(L * R)) };
  }
  // moon from the main terms of Meeus ch. 47 (good to about 0.1°): RA, declination, distance in km,
  // and phase P from the sun-moon elongation (0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter)
  function moonEq(d) {
    const T = d / 36525, s = (x) => Math.sin(x * R), co = (x) => Math.cos(x * R);
    const L = 218.3164477 + 481267.88123421 * T, D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T;
    const Mm = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T;
    const lam = L + 6.288774 * s(Mm) + 1.274027 * s(2 * D - Mm) + 0.658314 * s(2 * D) + 0.213618 * s(2 * Mm) - 0.185116 * s(M) - 0.114332 * s(2 * F)
      + 0.058793 * s(2 * D - 2 * Mm) + 0.057066 * s(2 * D - M - Mm) + 0.053322 * s(2 * D + Mm) + 0.045758 * s(2 * D - M) - 0.040923 * s(M - Mm)
      - 0.03472 * s(D) - 0.030383 * s(M + Mm);
    const bet = 5.128122 * s(F) + 0.280602 * s(Mm + F) + 0.277693 * s(Mm - F) + 0.173237 * s(2 * D - F) + 0.055413 * s(2 * D - F + Mm) + 0.046271 * s(2 * D - F - Mm);
    const dist = 385000.56 - 20905.355 * co(Mm) - 3699.111 * co(2 * D - Mm) - 2955.968 * co(2 * D) - 569.925 * co(2 * Mm);
    const ob = (23.439 - 3.6e-7 * d) * R, l = lam * R, b = bet * R;
    return {
      RA: Math.atan2(Math.sin(l) * Math.cos(ob) - Math.tan(b) * Math.sin(ob), Math.cos(l)) / R,
      dec: Math.asin(Math.sin(b) * Math.cos(ob) + Math.cos(b) * Math.sin(ob) * Math.sin(l)),
      dist, P: (((lam - sunEq(d).L) % 360) + 360) % 360 / 360,
    };
  }
  // ms = epoch milliseconds
  function solar(ms, lat, lon) { const d = j2k(ms), s = sunEq(d); return horizon(d, lat, lon, s.RA, s.dec); }
  function lunar(ms, lat, lon) {
    const d = j2k(ms), m = moonEq(d), p = horizon(d, lat, lon, m.RA, m.dec);
    p.el -= Math.asin(6378.14 / m.dist) / R * Math.cos(p.el * R); // parallax: seen from the ground, the moon sits up to 1° lower
    p.P = m.P; return p;
  }
  // canvas angle (0 = right, PI/2 = down) from the moon toward the sun along the sky: the side the moon is lit on
  function litSide(m, s) {
    const da = (s.az - m.az) * R, e1 = m.el * R, e2 = s.el * R;
    return Math.atan2(Math.sin(da) * Math.cos(e2), Math.cos(e1) * Math.sin(e2) - Math.sin(e1) * Math.cos(e2) * Math.cos(da)) - Math.PI / 2;
  }
  // sky -> screen: azimuth 105°-255° spans the width; horizon 86% down, and a body climbs fast at first so a
  // winter noon sun clears the digits
  const skyX = (W, az) => W * clamp(0.5 + (az - 180) / 150, -0.1, 1.1);
  const skyY = (H, el) => H * (el >= 0 ? 0.86 - 0.74 * Math.sqrt(Math.min(el, 30) / 30) : 0.86 - Math.max(el, -10) * 0.02);

  // The sun and moon change slowly, so each is drawn once into a small canvas (sp, one per scene) and redrawn only
  // when its look moves on: a frame then costs one drawImage instead of a large radial gradient.
  function sprite(sp, size) {
    if (!sp.cv) sp.cv = mk(size, size);
    else if (sp.cv.width !== size || sp.cv.height !== size) { sp.cv.width = size; sp.cv.height = size; }
    const g = sp.cv.getContext("2d"); g.clearRect(0, 0, size, size); return g;
  }
  // o: dim, glow, size
  const SUN = {}, SUN_CLOUDS = { dim: 0.7 }, SUN_FOG = { glow: 3, dim: 0.5 };
  function drawSun(c, e, o, sp) {
    if (e.el < -4) return;
    const a = clamp((e.el + 4) / 6, 0, 1) * (o.dim || 1), r = e.H * (o.size || 0.045), R = Math.ceil(r * (o.glow || 9));
    const q = Math.round(clamp(1 - e.el / 18, 0, 1) * 48); // redness: 0 high .. 48 on the horizon
    if (a <= 0.005) return;
    if (sp.H !== e.H || sp.q !== q) {
      sp.H = e.H; sp.q = q; const w = q / 48, g = sprite(sp, 2 * R), gr = g.createRadialGradient(R, R, 0, R, R, R);
      gr.addColorStop(0, `rgba(255,${240 - 70 * w | 0},${205 - 130 * w | 0},0.6)`);
      gr.addColorStop(0.22, `rgba(255,${215 - 80 * w | 0},${150 - 100 * w | 0},0.2)`);
      gr.addColorStop(1, "rgba(255,190,120,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 2 * R, 2 * R);
      g.fillStyle = `rgb(255,${250 - 55 * w | 0},${236 - 120 * w | 0})`; g.beginPath(); g.arc(R, R, r, 0, 7); g.fill();
    }
    c.globalAlpha = a; c.drawImage(sp.cv, e.sx - R, e.sy - R); c.globalAlpha = 1;
  }
  // e.moon: x, y, a (horizon fade), P (phase), rot (lit side). By day only the lit part shows, paler, and not
  // while the moon is close to the sun.
  function drawMoon(c, e, a, sp) {
    const m = e.moon, n = e.night, el = Math.min(m.P, 1 - m.P) * 2; // el: 0 new .. 1 full
    a *= m.a * sstep(0.04, 0.12, el) * (n + (1 - n) * 0.8 * sstep(0.1, 0.25, el)); if (a <= 0.01) return;
    const r = e.H * 0.055, q = Math.round(n * 32), h = q ? Math.ceil(r * 5) : Math.ceil(r) + 1; // h: half the sprite
    if (m.x + h < 0 || m.x - h > e.W) return;
    const p = Math.round(m.P * 720), o = Math.round(m.rot * 90);
    if (sp.H !== e.H || sp.p !== p || sp.o !== o || sp.q !== q) {
      sp.H = e.H; sp.p = p; sp.o = o; sp.q = q;
      const g = sprite(sp, 2 * h), k = Math.cos(m.P * 2 * Math.PI), nn = q / 32;
      g.translate(h, h); g.rotate(m.rot);
      if (q) {
        const gr = g.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 4.5);
        gr.addColorStop(0, `rgba(210,222,255,${0.22 * nn})`); gr.addColorStop(1, "rgba(210,222,255,0)");
        g.fillStyle = gr; g.fillRect(-r * 5, -r * 5, r * 10, r * 10);
        g.fillStyle = `rgba(70,80,105,${0.45 * nn})`; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      }
      // lit half on the right (rotated toward the sun), closed by the terminator: a crescent bulges right, gibbous left
      g.fillStyle = css(mixc([238, 243, 250], [243, 239, 226], nn)); g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
      if (k > 0) g.ellipse(0, 0, k * r, r, 0, Math.PI / 2, -Math.PI / 2, true);
      else g.ellipse(0, 0, -k * r, r, 0, Math.PI / 2, 1.5 * Math.PI, false);
      g.fill(); g.setTransform(1, 0, 0, 1, 0, 0);
    }
    c.globalAlpha = a; c.drawImage(sp.cv, m.x - h, m.y - h); c.globalAlpha = 1;
  }

  // tileable (in x) value noise, baked once into a texture
  function makeNoise(seed) {
    const g = new Float32Array(65536), r = rng(seed); for (let i = 0; i < g.length; i++) g[i] = r();
    return (x, y, px) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = yi & 255, y1 = (yi + 1) & 255;
      const a = g[y0 * 256 + x0], b = g[y0 * 256 + x1], cc = g[y1 * 256 + x0], d = g[y1 * 256 + x1];
      return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
    };
  }
  function fbm(n, x, y, px, oc) { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oc; i++) { s += a * n(x * f, y * f, px * f); t += a; a *= 0.5; f *= 2; } return s / t; }
  function bakeNoise(w, h, o) {
    const cv = mk(w, h), c = cv.getContext("2d"), im = c.createImageData(w, h), d = im.data, n = makeNoise(o.seed);
    const P = o.cells, sy = o.stretch || 1, L = hex(o.lit), S = hex(o.shade);
    for (let y = 0; y < h; y++) {
      const yf = o.yfade ? sstep(o.yfade[0], o.yfade[1], y / h) * (1 - sstep(o.yfade[2], o.yfade[3], y / h)) : 1;
      for (let x = 0; x < w; x++) {
        const u = x / w * P, v = y / w * P * sy + o.seed % 97, f = fbm(n, u, v, P, 5), dn = sstep(1 - o.cover, 1 - o.cover + o.soft, f) * yf, i = (y * w + x) * 4;
        if (dn < 0.003) { d[i + 3] = 0; continue; }
        const up = fbm(n, u, v - 0.35 * sy, P, 3), l = clamp(0.62 - (up - f) * 4.5 + (1 - y / h) * 0.15, 0, 1), col = mixc(S, L, l);
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255 * dn;
      }
    }
    c.putImageData(im, 0, 0); return cv;
  }
  function scroll(c, tex, off, y, W, h, a) {
    if (a <= 0.005) return; c.globalAlpha = a; const x = -(((off % W) + W) % W);
    c.drawImage(tex, x, y, W, h); c.drawImage(tex, x + W, y, W, h); c.globalAlpha = 1;
  }
  function softDot(r) {
    const cv = mk(r * 2, r * 2), c = cv.getContext("2d"), g = c.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.45, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, r * 2, r * 2); return cv;
  }

  // ---- layers ----
  function Stars(n, seed) {
    const r = rng(seed), S = [];
    for (let i = 0; i < n; i++) { const t = r(); S.push([r(), r() * 0.8, r() < 0.1 ? 1.7 : r() < 0.35 ? 1.1 : 0.7, 0.35 + 0.65 * r(), r() * 6.3, 0.6 + r() * 1.4, t < 0.15 ? "#ffd6b4" : t < 0.3 ? "#bed2ff" : "#ffffff"]); }
    S.sort((x, y) => (x[6] < y[6] ? -1 : x[6] > y[6] ? 1 : 0)); // grouped by colour: three fillStyle changes a frame
    return (c, e, t, dim) => {
      const a = e.night * (dim || 1); if (a <= 0.01) return;
      let col = "";
      for (let i = 0; i < S.length; i++) {
        const s = S[i], z = Math.max(1, s[2] * e.H / 320);
        if (s[6] !== col) { col = s[6]; c.fillStyle = col; }
        c.globalAlpha = a * s[3] * (0.55 + 0.45 * Math.sin(t * s[5] + s[4]));
        c.fillRect(s[0] * e.W - z / 2, s[1] * e.H - z / 2, z, z);
      }
      c.globalAlpha = 1;
    };
  }
  // o: cells, cover, soft, seed, stretch, h (height / width), y (top / H), speed, a, yfade, lit/shade (day), nlit/nshade (night)
  function NoiseSky(o) {
    let T = null, key = 0;
    return (c, e, t) => {
      if (key !== e.W) {
        key = e.W; const tw = Math.min(384, e.W), th = Math.round(tw * (o.h || 0.6));
        T = { d: bakeNoise(tw, th, Object.assign({}, o, { lit: o.lit || "#ffffff", shade: o.shade || "#8792a6" })),
          n: bakeNoise(tw, th, Object.assign({}, o, { lit: o.nlit || "#4a5366", shade: o.nshade || "#1b2029" })) };
      }
      const H = e.W * (o.h || 0.6), y = e.H * (o.y || 0), off = t * e.W * (o.speed || 0.01), a = o.a || 1;
      scroll(c, T.d, off, y, e.W, H, e.day * a); scroll(c, T.n, off, y, e.W, H, (1 - e.day) * a);
    };
  }
  function Rain(o) {
    let D = null; const r = rng(o.seed || 7), LY = o.layers || [[70, 0.045, 1.1, 0.8, 0.2], [45, 0.075, 1.7, 1.1, 0.3], [22, 0.11, 2.4, 1.6, 0.45]];
    return (c, e, dt) => {
      if (!D || D.W !== e.W) { D = LY.map((l) => { const a = []; for (let i = 0; i < l[0]; i++) a.push([r() * e.W * 1.3, r() * e.H, 0.85 + r() * 0.3]); return a; }); D.W = e.W; }
      const wind = o.wind || 0.16, col = e.day > 0.3 ? "200,214,232" : "150,165,190", px = e.H / 320;
      LY.forEach((l, li) => {
        const len = l[1] * e.H, sp = l[2] * e.H; c.strokeStyle = `rgba(${col},${l[4]})`; c.lineWidth = Math.max(0.8, l[3] * px); c.beginPath();
        D[li].forEach((d) => {
          d[1] += sp * d[2] * dt; d[0] -= sp * d[2] * dt * wind;
          if (d[1] > e.H) { d[1] -= e.H + len; d[0] = r() * e.W * 1.3; }
          c.moveTo(d[0], d[1]); c.lineTo(d[0] + len * wind, d[1] - len);
        });
        c.stroke();
      });
    };
  }
  function Snow(o) {
    let F = null; const r = rng(o.seed || 11), sprite = softDot(16), LY = o.layers;
    return (c, e, dt, t) => {
      if (!F || F.W !== e.W) { F = LY.map((l) => { const a = []; for (let i = 0; i < l[0]; i++) a.push([r() * e.W, r() * e.H, r() * 6.3, 0.7 + r() * 0.6]); return a; }); F.W = e.W; }
      LY.forEach((l, li) => {
        const s = l[1] * e.H, sp = l[2] * e.H; c.globalAlpha = l[3] * (e.day > 0.3 ? 1 : 0.75);
        F[li].forEach((f) => {
          f[1] += sp * f[3] * dt; f[0] += Math.sin(t * 0.9 + f[2]) * l[4] * e.H * dt;
          if (f[1] > e.H + s) { f[1] = -s; f[0] = r() * e.W; }
          if (f[0] > e.W + s) f[0] -= e.W + 2 * s; if (f[0] < -s) f[0] += e.W + 2 * s;
          c.drawImage(sprite, f[0] - s, f[1] - s, s * 2, s * 2);
        });
      });
      c.globalAlpha = 1;
    };
  }
  function bolt(x0, y0, x1, y1, dsp, dep, M, Bs) {
    if (dep === 0) { M.push([x0, y0, x1, y1]); return; }
    const mx = (x0 + x1) / 2 + (Math.random() - 0.5) * dsp, my = (y0 + y1) / 2 + (Math.random() - 0.5) * dsp * 0.25;
    bolt(x0, y0, mx, my, dsp / 2, dep - 1, M, Bs); bolt(mx, my, x1, y1, dsp / 2, dep - 1, M, Bs);
    if (Bs && dep > 2 && Math.random() < 0.35) { const bx = mx + (Math.random() - 0.5) * dsp * 2.2, by = my + Math.abs(y1 - y0) * (0.15 + 0.25 * Math.random()); bolt(mx, my, bx, by, dsp / 2.4, dep - 2, Bs, null); }
  }
  function drawSegs(c, S, w, col) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); S.forEach((s) => { c.moveTo(s[0], s[1]); c.lineTo(s[2], s[3]); }); c.stroke(); }
  function veil(c, e, col, a) { if (a <= 0) return; c.fillStyle = css(col, a); c.fillRect(0, 0, e.W, e.H); }

  // ---- scenes (the picks: Clear A, Clouds B, Rain A, Thunder B, Snow A, Fog A) ----
  const DECK = (cover, k) => [
    NoiseSky({ cells: 4, cover: cover, soft: 0.34, seed: 3, stretch: 1.6, h: 0.62, speed: 0.006, yfade: [0, 0.12, 0.85, 1] }),
    NoiseSky({ cells: 6, cover: cover * k, soft: 0.3, seed: 8, stretch: 1.4, h: 0.6, y: 0.12, speed: 0.014, a: 0.9, yfade: [0, 0.15, 0.8, 1] }),
  ];
  function makeScene(kind) {
    const st = {}, sun = {}, moon = {};
    let sky = kind, f;
    if (kind === "clear") {
      const s = Stars(120, 3);
      f = (c, e, t) => { drawSun(c, e, SUN, sun); s(c, e, t); drawMoon(c, e, 1, moon); };
    } else if (kind === "partly") {
      const s = Stars(80, 3), d = DECK(0.4, 0.8);
      f = (c, e, t) => { drawSun(c, e, SUN, sun); s(c, e, t, 0.8); drawMoon(c, e, 0.9, moon); d[0](c, e, t); d[1](c, e, t); };
    } else if (kind === "clouds") {
      const d = DECK(0.66, 0.85);
      f = (c, e, t) => { drawSun(c, e, SUN_CLOUDS, sun); d[0](c, e, t); d[1](c, e, t); };
    } else if (kind === "rain" || kind === "pouring") {
      sky = "rain";
      const n = NoiseSky({ cells: 4, cover: 0.8, soft: 0.4, seed: 12, h: 0.55, speed: 0.008, lit: "#a9b2c0", shade: "#56606f", yfade: [-1, 0, 0.7, 1] });
      const r = Rain(kind === "pouring" ? { wind: 0.2, layers: [[110, 0.05, 1.2, 0.8, 0.24], [70, 0.08, 1.8, 1.1, 0.34], [35, 0.12, 2.6, 1.6, 0.48]] } : {});
      f = (c, e, t, dt) => { n(c, e, t); r(c, e, dt); };
    } else if (kind === "storm") {
      const n = NoiseSky({ cells: 4, cover: 0.9, soft: 0.4, seed: 33, h: 0.6, speed: 0.012, lit: "#7c8594", shade: "#2b313b", nlit: "#3a404c", nshade: "#0e1015", yfade: [-1, 0, 0.75, 1] });
      const r = Rain({ wind: 0.22 });
      let nx = 2, b = null;
      f = (c, e, t, dt) => {
        n(c, e, t); r(c, e, dt); nx -= dt;
        if (nx < 0 && !b) {
          const x = e.W * (0.15 + 0.7 * Math.random()), M = [], B = [];
          bolt(x, -5, x + (Math.random() - 0.5) * e.W * 0.3, e.H * (0.75 + 0.25 * Math.random()), e.W * 0.16, 7, M, B);
          b = { M, B, x, f: 0 }; nx = 6 + Math.random() * 9;
        }
        if (b) {
          b.f += dt; const k = b.f < 0.06 ? 1 : b.f < 0.12 ? 0.2 : b.f < 0.22 ? 0.9 : Math.max(0, 0.9 - (b.f - 0.22) * 2.2), px = e.H / 320;
          c.save(); c.globalCompositeOperation = "lighter";
          const g = c.createRadialGradient(b.x, e.H * 0.1, 0, b.x, e.H * 0.1, e.W * 0.45);
          g.addColorStop(0, `rgba(190,200,255,${0.4 * k})`); g.addColorStop(1, "rgba(190,200,255,0)"); c.fillStyle = g; c.fillRect(0, 0, e.W, e.H);
          drawSegs(c, b.M, 7 * px, `rgba(150,170,255,${0.25 * k})`); drawSegs(c, b.B, 3 * px, `rgba(150,170,255,${0.2 * k})`);
          drawSegs(c, b.M, 1.8 * px, `rgba(255,255,255,${k})`); drawSegs(c, b.B, 0.9 * px, `rgba(235,240,255,${0.8 * k})`);
          c.restore(); if (b.f > 0.65) b = null;
        }
      };
    } else if (kind === "snow") {
      const n = NoiseSky({ cells: 4, cover: 0.7, soft: 0.45, seed: 41, h: 0.5, speed: 0.006, lit: "#eef1f6", shade: "#a7b0be", yfade: [-1, 0, 0.7, 1] });
      const s = Snow({ layers: [[90, 0.006, 0.05, 0.6, 0.01], [55, 0.011, 0.09, 0.8, 0.02], [22, 0.02, 0.15, 0.95, 0.03]] });
      f = (c, e, t, dt) => { n(c, e, t); s(c, e, dt, t); };
    } else {
      sky = "fog";
      const a = NoiseSky({ cells: 3, cover: 0.62, soft: 0.55, seed: 51, stretch: 2.6, yfade: [0, 0.3, 0.85, 1], h: 0.5, y: 0.35, speed: 0.01, lit: "#f1f3f5", shade: "#c6ccd3", nlit: "#4a4f57", nshade: "#30343a", a: 0.75 });
      const b = NoiseSky({ cells: 4, cover: 0.6, soft: 0.55, seed: 53, stretch: 2.2, yfade: [0, 0.3, 0.85, 1], h: 0.45, y: 0.55, speed: -0.007, lit: "#eef0f2", shade: "#c2c8cf", nlit: "#454a52", nshade: "#2c3036", a: 0.8 });
      f = (c, e, t) => { drawSun(c, e, SUN_FOG, sun); a(c, e, t); b(c, e, t); veil(c, e, e.day > 0.4 ? [225, 229, 234] : [60, 64, 72], 0.18); };
    }
    return (c, e, t, dt) => { drawSky(c, st, e, sky); f(c, e, t, dt); };
  }

  // linear luminance helper for the text-contrast sampler
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const SW = 32, SH = 20; // contrast sampler resolution

  /* ================= alert helpers ================= */
  // config value -> "off" | "environment_canada" | "entity" (true is the v2.5 Environment Canada switch)
  function alertMode(v) {
    if (v === true) return "environment_canada";
    return v === "environment_canada" || v === "entity" ? v : "off";
  }
  // severity / awareness level / colour text -> pill colour
  function alertColour(v) {
    const s = String(v == null ? "" : v).toLowerCase();
    if (/red|extreme|\b4\b/.test(s)) return "red";
    if (/orange|severe|\b3\b/.test(s)) return "orange";
    if (/yellow|moderate|minor|\b2\b/.test(s)) return "yellow";
    return "grey";
  }

  /* ================= card ================= */
  const CSS = `
  :host { display:block; height:100%; }
  * { box-sizing:border-box; }
  .root { position:relative; width:100%; height:calc(100vh - var(--header-height, 56px)); min-height:240px;
    overflow:hidden; color:#fff; user-select:none; -webkit-user-select:none; touch-action:none;
    font-family:system-ui,sans-serif; background:#000;
    border-radius:var(--ha-card-border-radius, 12px); }
  .root.full { position:fixed; top:0; right:0; bottom:0; left:0; width:100vw; height:100vh; z-index:7; border-radius:0; }
  .track { position:absolute; top:0; left:0; height:100%; width:300%; display:flex;
    transform:translate3d(-33.3333%,0,0); will-change:transform; }
  .track.anim { transition:transform .38s cubic-bezier(.2,.8,.2,1); }
  .pane { position:relative; width:33.3333%; height:100%; overflow:hidden; }

  /* ---- clock face ---- */
  canvas.sky { position:absolute; top:0; left:0; width:100%; height:100%; display:block; background:#0b1328; }
  /* own layer: sky frames don't repaint the text and its blurred halo */
  .face { position:absolute; top:0; right:0; bottom:0; left:0; display:flex; flex-direction:column; align-items:center; justify-content:center;
    will-change:transform; }
  .face > div { color:#fff; text-shadow:0 1px 3px rgba(0,0,0,.3); transition:color 1.2s, text-shadow 1.2s; }
  .face > div.dark { color:#141a24; text-shadow:0 1px 2px rgba(255,255,255,.25); }
  .face > div.time { text-shadow:var(--time-shadow, 0 1px 3px rgba(0,0,0,.3)); }
  .face > div.time.dark { text-shadow:var(--time-shadow-dark, 0 1px 2px rgba(255,255,255,.25)); }
  .wx { display:flex; align-items:center; font-size:7.5vh; font-weight:400; opacity:.95; line-height:1; white-space:nowrap; }
  .wx ha-icon { --mdc-icon-size:8.5vh; margin-right:1.6vh; }
  .time { font-weight:500; letter-spacing:-0.02em; line-height:.92; white-space:nowrap; font-variant-numeric:tabular-nums; }
  .ampm { font-size:.18em; font-weight:400; letter-spacing:0; margin-left:.12em; opacity:.85; }
  .date { font-size:7.5vh; font-weight:400; opacity:.95; white-space:nowrap; }
  .cond { display:none; }
  .dots { position:absolute; bottom:2.6vh; left:0; right:0; display:flex; justify-content:center; }
  /* weather alert pill, top centre of the clock face, coloured by the alert's risk colour */
  .alert { position:absolute; top:3.2vh; left:50%; transform:translateX(-50%); z-index:2; display:none; align-items:center;
    max-width:92%; padding:1.2vh 3vh 1.2vh 2.4vh; border-radius:99px; font-size:5vh; line-height:1.15; white-space:nowrap;
    color:#fff; box-shadow:0 .4vh 1.6vh rgba(0,0,0,.25); }
  .alert.on { display:flex; }
  .alert span { overflow:hidden; text-overflow:ellipsis; }
  .alert ha-icon { --mdc-icon-size:5.4vh; margin-right:1.2vh; flex:none; }
  .alert b { flex:none; margin-left:1.6vh; padding:.2vh 1.2vh; border-radius:99px; background:rgba(0,0,0,.22); font-size:3.8vh; font-weight:500; }
  .alert.c-yellow { background:#f5c518; color:#2b2100; }
  .alert.c-orange { background:#ec7a1c; }
  .alert.c-red { background:#d7263d; }
  .alert.c-grey { background:rgba(70,78,92,.9); }
  /* page dots: hidden until the screen is touched */
  .face > .dots { opacity:0; transition:opacity .5s, color 1.2s, text-shadow 1.2s; }
  .face > .dots.show { opacity:1; transition:opacity .15s, color 1.2s, text-shadow 1.2s; }
  .dots i { margin:0 .7vh; width:1.3vh; height:1.3vh; border-radius:50%; background:currentColor; opacity:.35; }
  .dots i.on { opacity:.9; }

  /* classic (v2.0): weather / time / date / condition text, stacked */
  .l-classic .time { margin:2.5vh 0 3vh; }
  .l-classic .cond { display:block; font-size:5.5vh; opacity:.75; margin-top:1.4vh; }

  /* new layouts: time alone in the middle, weather (icon + temp) and date pinned to the edges */
  .face:not(.l-classic) .wx, .face:not(.l-classic) .date { position:absolute; height:11vh; display:flex; align-items:center; }
  .face:not(.l-classic) .wx { font-size:8.5vh; }
  .face:not(.l-classic) .wx ha-icon { --mdc-icon-size:11vh; margin-right:1.4vh; }
  .face:not(.l-classic) .date { font-size:7vh; }
  /* feels-like: small person icon + value beside the temperature */
  .wx .feels { display:flex; align-items:center; font-size:1em; margin-left:3vh; }
  .wx .feels.off { display:none; }
  .face .wx .feels ha-icon { --mdc-icon-size:7.5vh; margin-right:.3vh; }
  .face:not(.l-classic) .wx .feels ha-icon { --mdc-icon-size:8.5vh; }

  /* ---- weather page (now strip + day columns) ---- */
  .wxpane { background:#0e1726; color:#fff; display:flex; flex-direction:column; padding:4vh 5vh 3vh; }
  .wnow { display:flex; align-items:center; justify-content:space-between; padding-bottom:3vh; border-bottom:1px solid rgba(255,255,255,.16); }
  .wbig { display:flex; align-items:center; font-size:13vh; font-weight:300; line-height:1; white-space:nowrap; }
  .wbig > ha-icon { --mdc-icon-size:14vh; margin-right:1.5vh; }
  .wf { display:flex; align-items:center; margin-left:4vh; }
  .wf.off { display:none; }
  .wf ha-icon { --mdc-icon-size:12vh; }
  .wc { font-size:5.5vh; opacity:.7; margin-top:1.2vh; }
  .wm { display:grid; grid-template-columns:auto auto; grid-gap:2.2vh 5vh; font-size:5.5vh; white-space:nowrap; }
  .wm > div { display:flex; align-items:center; }
  .wm ha-icon { --mdc-icon-size:6vh; margin-right:1.2vh; opacity:.7; }
  .wdays { flex:1; display:flex; padding-top:2.5vh; }
  .wd { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:space-around; }
  .wd + .wd { border-left:1px solid rgba(255,255,255,.07); }
  .wd .dn { font-size:5.5vh; opacity:.8; }
  .wd.today .dn { opacity:1; font-weight:500; }
  .wd > ha-icon { --mdc-icon-size:11vh; }
  .wd .hi { font-size:8vh; }
  .wd .lo { font-size:6vh; opacity:.55; }
  .wd .pp { font-size:4.5vh; color:#8fc3ff; min-height:5vh; display:flex; align-items:center; white-space:nowrap; }
  .wd .pp ha-icon { --mdc-icon-size:4.5vh; }
  .wnone { margin:auto; font-size:5vh; opacity:.6; }
  .l-header { padding-top:9vh; }
  .l-header .wx { top:4vh; right:5vh; }
  .l-header .date { top:4vh; left:5.5vh; }
  .l-footer { padding-bottom:9vh; }
  .l-footer .wx { bottom:5vh; right:5vh; }
  .l-footer .date { bottom:5vh; left:5.5vh; }
  .l-stack .wx { top:3.5vh; left:50%; transform:translateX(-50%); }
  .l-stack .date { bottom:6vh; left:50%; transform:translateX(-50%); }
  .l-diagonal .wx { top:4vh; right:5vh; }
  .l-diagonal .date { bottom:5vh; left:5.5vh; }
  /* an alert pill takes the top edge: footer leaves it free, header moves the pill to the bottom,
     and the other layouts move down a band (the time shrinks to fit, see _fitTime) */
  .face.l-header ~ .alert { top:auto; bottom:4vh; }
  .face.al.l-classic, .face.al.l-stack, .face.al.l-diagonal { padding-top:9vh; }
  .face.al.l-stack .wx { top:12.5vh; }
  .face.al.l-diagonal .wx { top:13vh; }

  /* ---- camera ---- */
  .campane { background:#000; display:flex; align-items:center; justify-content:center; }
  .camwrap { position:relative; }
  /* HA's players cap video at 100vh - 97px (room for a header): lift it so the stream gets the full height */
  .camwrap > * { display:block; width:100%; --ha-card-border-radius:0; --ha-card-border-width:0; --video-max-height:100vh;
    --ha-card-background:#000; --card-background-color:#000; background:#000; }
  .camlabel { position:absolute; top:2.4vh; left:2.4vh; z-index:2; display:flex; align-items:center;
    padding:.8vh 1.8vh; border-radius:99px; background:rgba(0,0,0,.45); font-size:4.2vh; }
  .camlabel b { margin-right:1vh; width:1.4vh; height:1.4vh; border-radius:50%; background:#ff5252; }
  .camhint { color:rgba(255,255,255,.6); font-size:5vh; }
  .camclose { position:absolute; top:2vh; right:2vh; z-index:2; width:9vh; height:9vh; border-radius:50%;
    background:rgba(0,0,0,.45); display:flex; align-items:center; justify-content:center; }
  .camclose ha-icon { --mdc-icon-size:5.5vh; }
  `;

  class SmartClockCard extends HTMLElement {
    setConfig(config) {
      if (!config || !config.weather) throw new Error("Set weather: weather.xxx");
      this._unsubFc();
      this._fc = null;
      this._alertsAt = 0;
      this._alertKey = null;
      this._config = Object.assign({
        sun: "sun.sun", fullscreen: "auto", animations: true, camera_timeout: 60, camera_aspect: 4 / 3,
        show_ampm: false, fps: 30, render_scale: 1, layout: "classic", time_weight: 500, time_halo: 0.6, time_halo_blur: 6, font_family: "system-ui, sans-serif",
        rain_window: 15, stale_minutes: 20, feels_like_icon: "mdi:human-handsdown", forecast_days: 7, forecast_timeout: 60, alerts_refresh: 600,
        time_format: "auto",
      }, config);
      if (LAYOUTS.indexOf(this._config.layout) < 0) this._config.layout = "classic";
      this._config.alerts = alertMode(this._config.alerts);
      if (this._root) this._render();
      else if (this.isConnected) this._build();
    }

    static getStubConfig(hass) {
      const w = Object.keys(hass.states).find((e) => e.startsWith("weather."));
      return { weather: w || "weather.home", layout: "footer" };
    }

    static getConfigElement() {
      return loadHaForm().then(() => document.createElement(EDITOR_TAG));
    }
    getCardSize() { return 8; }
    getGridOptions() { return { columns: "full", rows: 8 }; }

    connectedCallback() {
      this._mq = window.matchMedia("(max-width: 1024px) and (max-height: 640px)");
      if (!this._root && this._config) this._build();
      this._tick();
      clearInterval(this._timer);
      this._timer = setInterval(() => this._tick(), 1000);
      this._mqh = () => this._applyFull();
      this._mq.addEventListener ? this._mq.addEventListener("change", this._mqh) : this._mq.addListener(this._mqh);
      this._resize = () => { this._sizeCam(); this._fitTime(); };
      window.addEventListener("resize", this._resize);
      this._applyFull();
      this._startLoop();
    }

    disconnectedCallback() {
      clearInterval(this._timer);
      clearTimeout(this._back);
      cancelAnimationFrame(this._raf);
      this._raf = 0;
      if (this._mq) this._mq.removeEventListener ? this._mq.removeEventListener("change", this._mqh) : this._mq.removeListener(this._mqh);
      window.removeEventListener("resize", this._resize);
      this._unsubFc();
      this._showPage(0, false);
    }

    set hass(hass) {
      const prev = this._hass;
      this._hass = hass;
      if (!this._config) return;
      if (!this._root) this._build();
      this._update();
      this._subFc();
      if (this._camCard) this._camCard.hass = hass;
      const t = this._config.show_camera_on;
      if (t && this._config.camera && prev && prev.states[t] && hass.states[t]
          && prev.states[t].state !== "on" && hass.states[t].state === "on") this._showPage(1, true);
    }

    _build() {
      const sr = this.attachShadow({ mode: "open" });
      sr.innerHTML = `<style>${CSS}</style>
        <div class="root">
          <div class="track">
            <div class="pane campane"><div class="camhint">Camera</div></div>
            <div class="pane clockpane">
              <canvas class="sky"></canvas>
              <div class="face">
                <div class="wx"><ha-icon class="wxi"></ha-icon><span class="temp"></span><span class="feels off"><ha-icon></ha-icon><span class="fl"></span></span></div>
                <div class="time"></div>
                <div class="date"></div>
                <div class="cond"></div>
                <div class="dots"></div>
              </div>
              <div class="alert"></div>
            </div>
            <div class="pane wxpane">
              <div class="wnow">
                <div><div class="wbig"><ha-icon></ha-icon><span class="wt"></span><span class="wf off"><ha-icon></ha-icon><span></span></span></div><div class="wc"></div></div>
                <div class="wm"><div class="m-h"><ha-icon icon="mdi:water-percent"></ha-icon><span></span></div><div class="m-w"><ha-icon icon="mdi:weather-windy"></ha-icon><span></span></div><div class="m-r"><ha-icon icon="mdi:umbrella-outline"></ha-icon><span></span></div><div class="m-p"><ha-icon icon="mdi:gauge"></ha-icon><span></span></div></div>
              </div>
              <div class="wdays"></div>
            </div>
          </div>
        </div>`;
      this._root = sr.querySelector(".root");
      this._track = sr.querySelector(".track");
      this._campane = sr.querySelector(".campane");
      this._cv = sr.querySelector("canvas.sky");
      this._ctx = this._cv.getContext("2d");
      this._face = sr.querySelector(".face");
      this._els = {
        wx: sr.querySelector(".wx"), icon: sr.querySelector(".wx .wxi"), temp: sr.querySelector(".temp"),
        feels: sr.querySelector(".feels"), feelsIcon: sr.querySelector(".feels ha-icon"), feelsVal: sr.querySelector(".feels .fl"), time: sr.querySelector(".time"),
        date: sr.querySelector(".date"), cond: sr.querySelector(".cond"), dots: sr.querySelector(".dots"),
        alert: sr.querySelector(".clockpane > .alert"),
      };
      const wp = sr.querySelector(".wxpane");
      this._wx = {
        icon: wp.querySelector(".wbig > ha-icon"), temp: wp.querySelector(".wt"), feels: wp.querySelector(".wf"),
        feelsIcon: wp.querySelector(".wf ha-icon"), feelsVal: wp.querySelector(".wf span"), cond: wp.querySelector(".wc"),
        hum: wp.querySelector(".m-h"), wind: wp.querySelector(".m-w"), rain: wp.querySelector(".m-r"), pres: wp.querySelector(".m-p"),
        days: wp.querySelector(".wdays"),
      };
      this._smp = mk(SW, SH);
      this._smpCtx = this._smp.getContext("2d");
      this._cs = {};
      this._zones = {};
      this._page = 0;
      this._bindSwipe();
      this._render();
      this._startLoop();
    }

    _render() {
      this._face.className = "face l-" + this._config.layout;
      // time weight and halo (v2.5): glow behind the digits, dark under white text and light under dark text
      const tc = this._config, ha = clamp(Number(tc.time_halo) || 0, 0, 1), hb = Number(tc.time_halo_blur) || 6, rs = this._root.style;
      this._els.time.style.fontWeight = String(tc.time_weight || 500);
      this._root.style.fontFamily = String(tc.font_family || "system-ui, sans-serif");
      if (ha > 0) {
        rs.setProperty("--time-shadow", `0 0 ${hb}vh rgba(0,0,0,${ha}), 0 1px 3px rgba(0,0,0,${(ha * 0.7).toFixed(2)})`);
        rs.setProperty("--time-shadow-dark", `0 0 ${hb}vh rgba(255,255,255,${ha}), 0 1px 2px rgba(255,255,255,${(ha * 0.6).toFixed(2)})`);
      } else { rs.removeProperty("--time-shadow"); rs.removeProperty("--time-shadow-dark"); }
      // one dot per page: [camera] clock [weather]
      this._els.dots.innerHTML = this._config.camera || this._config.forecast
        ? (this._config.camera ? "<i></i>" : "") + "<i class='on'></i>" + (this._config.forecast ? "<i></i>" : "") : "";
      const fi = this._config.feels_like_icon || "mdi:human-handsdown";
      this._els.feelsIcon.setAttribute("icon", fi);
      this._wx.feelsIcon.setAttribute("icon", fi);
      this._applyFull();
      this._update();
      this._startLoop();
    }

    _applyFull() {
      if (!this._root) return;
      const f = this._config.fullscreen;
      const on = f === true || (f === "auto" && this._mq && this._mq.matches);
      this._root.classList.toggle("full", !!on);
      this._sizeCam();
      this._fitTime();
    }

    // CSS min() needs Chrome 79; the clock's WebView is 74, so size the time here.
    // Classic keeps the v2.0 size; the other layouts free the vertical space for a ~12% bigger time.
    _fitTime() {
      if (!this._root || !this._els) return;
      const W = this._root.clientWidth, H = this._root.clientHeight;
      if (!W || !H) return;
      const L = this._config.layout, classic = L === "classic";
      let hs = Number(this._config.time_scale) || (classic ? 0.55 : 0.62);
      const ws = classic ? 0.36 : 0.37;
      if (L !== "header" && L !== "footer" && this._face.classList.contains("al")) hs -= 0.1; // room for the alert band
      this._els.time.style.fontSize = `${Math.round(Math.min(H * hs, W * ws))}px`;
      this._fitEdges(W, H);
      this._measure();
    }

    // the date and the weather are sized by screen height, so on screens narrower than 5:3 they can
    // run off the sides (or, in header and footer, into each other): scale them down from where they're pinned
    _fitEdges(W, H) {
      const e = this._els, L = this._config.layout;
      e.date.style.transform = e.wx.style.transform = "";
      const fit = (el, need, room, origin, pre) => {
        if (!need || need <= room) return;
        el.style.transformOrigin = origin;
        el.style.transform = `${pre || ""}scale(${Math.max(0.3, room / need).toFixed(3)})`;
      };
      if (L === "header" || L === "footer") { // one row: edge margins + gap
        const need = e.date.offsetWidth + e.wx.offsetWidth, room = W - H * 0.165;
        fit(e.date, need, room, "left center");
        fit(e.wx, need, room, "right center");
      } else if (L === "diagonal") { // pinned to opposite edges
        fit(e.date, e.date.offsetWidth, W - H * 0.105, "left center");
        fit(e.wx, e.wx.offsetWidth, W - H * 0.1, "right center");
      } else { // centred: classic flows, stack is centred with translateX(-50%)
        const pre = L === "stack" ? "translateX(-50%) " : "";
        fit(e.date, e.date.offsetWidth, W - H * 0.11, "center center", pre);
        fit(e.wx, e.wx.offsetWidth, W - H * 0.11, "center center", pre);
      }
    }

    // where each text block sits, in sampler pixels; read only when layout or text changes
    _measure() {
      const cr = this._cv && this._cv.getBoundingClientRect();
      if (!cr || !cr.width || !cr.height) return;
      const z = {};
      ["wx", "time", "date", "cond", "dots"].forEach((k) => {
        const r = this._els[k].getBoundingClientRect();
        if (!r.width || !r.height) return;
        const x0 = clamp(Math.floor((r.left - cr.left) / cr.width * SW), 0, SW - 1), y0 = clamp(Math.floor((r.top - cr.top) / cr.height * SH), 0, SH - 1);
        const x1 = clamp(Math.ceil((r.right - cr.left) / cr.width * SW), x0 + 1, SW), y1 = clamp(Math.ceil((r.bottom - cr.top) / cr.height * SH), y0 + 1, SH);
        z[k] = [x0, y0, x1, y1];
      });
      this._zones = z;
    }

    _tz() {
      const h = this._hass;
      return h && h.config && h.config.time_zone ? h.config.time_zone : undefined;
    }

    _hour12() {
      const tf = String(this._config.time_format);
      if (tf === "12" || tf === "24") return tf === "12";
      const f = this._hass && this._hass.locale && this._hass.locale.time_format;
      return f === "12" ? true : f === "24" ? false : undefined;
    }

    _tick() {
      if (!this._root) return;
      this._alertsTick();
      const now = new Date();
      const lang = (this._hass && this._hass.locale && this._hass.locale.language) || navigator.language;
      let parts;
      try {
        parts = new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit", hour12: this._hour12(), timeZone: this._tz() })
          .formatToParts(now);
      } catch (e) {
        parts = new Intl.DateTimeFormat(lang, { hour: "numeric", minute: "2-digit" }).formatToParts(now);
      }
      const ap = (parts.find((p) => p.type === "dayPeriod") || {}).value;
      const hm = parts.filter((p) => p.type !== "dayPeriod").map((p) => p.value).join("").trim();
      const key = hm + (ap || "");
      if (key !== this._lastTime) {
        this._lastTime = key;
        this._els.time.innerHTML = hm + (ap && this._config.show_ampm ? `<span class="ampm">${ap}</span>` : "");
        let d;
        try {
          d = new Intl.DateTimeFormat(lang, { weekday: "long", month: "long", day: "numeric", timeZone: this._tz() }).format(now);
        } catch (e) { d = now.toDateString(); }
        this._els.date.textContent = d;
        this._fitTime();
        this._updateWx(); // re-check once a minute so the rain window can expire between HA updates
        if (this._config.animations === false) this._frame(performance.now(), true);
      }
    }

    _update() {
      if (!this._hass || !this._root) return;
      this._tick();
      this._updateWx();
    }

    // a station state counts only while its last measurement is newer than stale_minutes
    _fresh(s) {
      if (!s || s.state === "unavailable" || s.state === "unknown") return false;
      const at = Date.parse((s.attributes && s.attributes.last_measured) || s.last_updated);
      return isNaN(at) || Date.now() - at <= (Number(this._config.stale_minutes) || 20) * 60000;
    }

    // fresh numeric station reading, or null
    _num(id) {
      const s = id && this._hass.states[id];
      if (!this._fresh(s)) return null;
      const v = parseFloat(s.state);
      return isNaN(v) ? null : v;
    }

    // station rain: "pouring" | "rainy" | "dry", or null when the station has no fresh rain data
    _rain() {
      const c = this._config, rate = this._num(c.rain_rate);
      const lr = c.last_rain && this._hass.states[c.last_rain], lrOk = this._fresh(lr);
      if (rate === null && !lrOk) return null;
      if (rate !== null && rate >= 7.6) return "pouring";
      if (rate !== null && rate > 0) return "rainy";
      // the rate drops to 0 between gauge tips in light rain: the last-rain time bridges the gaps
      const t = lrOk ? Date.parse(lr.state) : NaN;
      if (!isNaN(t) && Date.now() - t < (Number(c.rain_window) || 15) * 60000) return "rainy";
      return "dry";
    }

    // snow, hail and lightning from the weather entity; rain from the station; sky (clear/clouds/fog) from the weather entity
    _cond(w) {
      const s = w.state, r = this._rain();
      if (r === null || /snow|hail|lightning/.test(s)) return s;
      if (r !== "dry") return r;
      return s === "rainy" || s === "pouring" ? "cloudy" : s;
    }

    _updateWx() {
      const h = this._hass;
      if (!h || !this._root) return;
      const w = h.states[this._config.weather];
      let t = this._num(this._config.temperature), icon = "mdi:weather-cloudy-alert", label = "Weather unavailable", scene = "clouds";
      if (w) {
        const night = this._sun().el < -0.833;
        const cond = this._cond(w);
        const m = COND[cond] || ["mdi:weather-cloudy", "clouds"];
        icon = (night && NIGHT_ICON[cond]) || m[0];
        scene = m[1];
        if (t === null) t = parseFloat(w.attributes.temperature);
        label = cond;
        try { if (h.formatEntityState) label = h.formatEntityState(cond === w.state ? w : Object.assign({}, w, { state: cond })); } catch (e) { /* keep raw */ }
      }
      setAttr(this._els.icon, "icon", icon);
      setText(this._els.cond, label);
      this._setScene(scene);
      const temp = t === null || isNaN(t) ? "--°" : `${Math.round(t)}°`;
      const fl = this._num(this._config.feels_like), feels = fl === null ? "" : `${Math.round(fl)}°`;
      if (temp !== this._els.temp.textContent || feels !== this._els.feelsVal.textContent) {
        this._els.temp.textContent = temp;
        this._els.feelsVal.textContent = feels;
        this._els.feels.classList.toggle("off", !feels);
        this._fitTime();
      }
      this._drawNow(w, icon, label, temp, feels);
      this._drawAlert();
    }

    /* ---- weather alerts: Environment Canada (api.weather.gc.ca allows cross-origin reads) or HA entities ---- */
    _alertsTick() {
      const c = this._config, h = this._hass;
      if (!c || c.alerts !== "environment_canada" || !h || !h.config || this._alertsBusy) return;
      const every = (Number(c.alerts_refresh) || 600) * 1000;
      if (Date.now() - (this._alertsAt || 0) < every) return;
      const lat = Number(c.alerts_latitude || h.config.latitude), lon = Number(c.alerts_longitude || h.config.longitude);
      if (isNaN(lat) || isNaN(lon)) return;
      this._alertsAt = Date.now();
      this._alertsBusy = true;
      const d = 0.02, url = "https://api.weather.gc.ca/collections/weather-alerts/items?f=json&skipGeometry=true&limit=100&lang=en&bbox="
        + [lon - d, lat - d, lon + d, lat + d].map((v) => v.toFixed(3)).join(",");
      const ac = window.AbortController ? new AbortController() : null, to = setTimeout(() => { if (ac) ac.abort(); }, 20000);
      fetch(url, ac ? { signal: ac.signal } : {})
        .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then((j) => { this._alerts = (j.features || []).map((f) => f.properties || {}); this._drawAlert(); })
        .catch(() => { this._alertsAt = Date.now() - every + 120000; }) // retry in 2 min, keep the last list
        .then(() => { clearTimeout(to); this._alertsBusy = false; });
    }

    // active alerts as { text, col, icon, r, start }, most severe first, then the earliest start
    _pickAlerts() {
      const mode = this._config.alerts;
      const list = mode === "environment_canada" ? this._ecAlerts() : mode === "entity" ? this._entityAlerts() : [];
      return list.sort((a, b) => b.r - a.r || a.start - b.start);
    }

    // Environment Canada: one per alert code, ranked by risk colour, then type (warning > watch > advisory)
    _ecAlerts() {
      const now = Date.now(), COL = { red: 3, orange: 2, yellow: 1 }, TYPE = { warning: 3, watch: 2, advisory: 1 }, by = {};
      (this._alerts || []).forEach((p) => {
        if (p.status_en === "ended" || p.status_en === "cancelled") return;
        const end = Date.parse(p.event_end_datetime || p.expiration_datetime);
        if (!isNaN(end) && end < now) return;
        const r = (COL[p.risk_colour_en] || 0) * 10 + (TYPE[p.alert_type] || 0), start = Date.parse(p.validity_datetime);
        const a = { p, r, start: isNaN(start) ? now : start }, o = by[p.alert_code];
        if (!o || a.r > o.r || (a.r === o.r && a.start < o.start)) by[p.alert_code] = a;
      });
      return Object.keys(by).map((k) => {
        const a = by[k], p = a.p;
        return {
          text: this._alertDay(a.start) + this._alertName(p.alert_name_en || p.alert_short_name_en),
          col: /^(yellow|orange|red)$/.test(p.risk_colour_en) ? p.risk_colour_en : "grey",
          icon: p.alert_type === "statement" ? "mdi:information-outline" : "mdi:alert-outline",
          r: a.r, start: a.start,
        };
      });
    }

    // HA entities (Meteoalarm, NWS alerts, a template binary sensor...): active when on, a number above 0,
    // or any other non-empty text; an Alerts / alerts list attribute gives one alert per entry
    _entityAlerts() {
      const h = this._hass, out = [], now = Date.now();
      if (!h) return out;
      const add = (name, sev, fb) => {
        const col = alertColour(sev), r = { red: 30, orange: 20, yellow: 10, grey: 0 }[col];
        out.push({ text: this._alertName(name || fb), col, icon: col === "grey" ? "mdi:information-outline" : "mdi:alert-outline", r, start: now });
      };
      [].concat(this._config.alert_entities || []).forEach((id) => {
        const s = h.states[id];
        if (!s) return;
        const st = String(s.state).trim().toLowerCase(), n = parseFloat(st), a = s.attributes || {};
        const on = st === "on" || st === "problem" || (!isNaN(n) && isFinite(st) ? n > 0
          : !/^(off|unknown|unavailable|none|no|clear|ok|safe|)$/.test(st));
        if (!on) return;
        const list = Array.isArray(a.Alerts) ? a.Alerts : Array.isArray(a.alerts) ? a.alerts : null;
        if (list && list.length) {
          list.forEach((x) => { if (x && typeof x === "object") add(x.Event || x.event || x.Headline || x.headline || x.title, x.Severity || x.severity || x.awareness_level, a.friendly_name || id); });
          return;
        }
        const text = isNaN(n) && st !== "on" && st !== "problem" ? s.state : "";
        const sevState = isFinite(st) || st === "on" || st === "problem" ? "" : s.state; // e.g. "3; orange; Severe"
        add(a.event || a.headline || a.title || a.alert || text, a.severity || a.awareness_level || a.level || a.colour || a.color || sevState, a.friendly_name || id);
      });
      return out;
    }

    // "special weather statement" -> "Weather statement", at most 4 words
    _alertName(name) {
      const n = String(name || "weather alert").replace(/^special\s+/i, "").split(/\s+/).slice(0, 4).join(" ");
      return n.charAt(0).toUpperCase() + n.slice(1);
    }

    // "" when in effect now or later today, "Tomorrow: ", else the weekday
    _alertDay(start) {
      if (start <= Date.now()) return "";
      const k = this._dkey(new Date(start));
      if (k === this._dkey(new Date())) return "";
      if (k === this._dkey(new Date(Date.now() + 864e5))) return "Tomorrow: ";
      const lang = (this._hass && this._hass.locale && this._hass.locale.language) || navigator.language;
      try { return new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: this._tz() }).format(new Date(start)) + ": "; } catch (e) { return ""; }
    }

    _drawAlert() {
      const el = this._els && this._els.alert;
      if (!el || !this._config) return;
      const list = this._pickAlerts(), a = list[0];
      const key = a ? [a.text, a.col, a.icon, list.length].join("|") : "";
      if (key === this._alertKey) return;
      this._alertKey = key;
      if (!a) { el.className = "alert"; el.innerHTML = ""; }
      else {
        el.className = "alert on c-" + a.col;
        el.innerHTML = `<ha-icon icon="${a.icon}"></ha-icon><span></span>` + (list.length > 1 ? `<b>+${list.length - 1}</b>` : "");
        el.querySelector("span").textContent = a.text;
      }
      if (this._face.classList.contains("al") !== !!a) {
        this._face.classList.toggle("al", !!a);
        this._fitTime();
      }
    }

    // weather page strip: same temperature, feels-like and condition as the clock, plus station metrics
    _drawNow(w, icon, label, temp, feels) {
      const x = this._wx, c = this._config, a = (w && w.attributes) || {};
      if (!x) return;
      setAttr(x.icon, "icon", icon);
      setText(x.temp, temp);
      setText(x.feelsVal, feels);
      if (x.feels.classList.contains("off") !== !feels) x.feels.classList.toggle("off", !feels);
      setText(x.cond, label);
      const pick = (id, fb) => { const v = this._num(id); return v !== null ? v : typeof fb === "number" ? fb : null; };
      const put = (el, v, txt) => {
        const d = v === null ? "none" : ""; if (el.style.display !== d) el.style.display = d;
        if (v !== null) setText(el.lastChild, txt(v));
      };
      put(x.hum, pick(c.humidity, a.humidity), (v) => `${Math.round(v)}%`);
      put(x.wind, pick(c.wind_speed, a.wind_speed), (v) => `${Math.round(v)} ${this._unit(c.wind_speed, a.wind_speed_unit || "km/h")}`);
      put(x.rain, this._num(c.rain_today), (v) => `${Math.round(v * 10) / 10} ${this._unit(c.rain_today, "mm")}`);
      put(x.pres, pick(c.pressure, a.pressure), (v) => `${Math.round(v)} ${this._unit(c.pressure, a.pressure_unit || "hPa")}`);
    }

    _unit(id, fb) {
      const s = id && this._hass.states[id];
      return (s && s.attributes && s.attributes.unit_of_measurement) || fb;
    }

    // YYYY-MM-DD in HA's time zone
    _dkey(d) {
      try { return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: this._tz() }).format(d); }
      catch (e) { return d.toISOString().slice(0, 10); }
    }

    _subFc() {
      const h = this._hass, id = this._config && this._config.forecast;
      if (!h || !id || this._fcSub || !h.connection || Date.now() < (this._fcRetry || 0)) return;
      this._fcSub = h.connection.subscribeMessage((ev) => { this._fc = (ev && ev.forecast) || []; this._drawFc(); },
        { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: id });
      this._fcSub.catch(() => { this._fcSub = null; this._fcRetry = Date.now() + 60000; });
    }

    _unsubFc() {
      const p = this._fcSub;
      this._fcSub = null;
      if (p) p.then((u) => { if (u) u(); }).catch(() => {});
    }

    // day columns. The day is the date part of each entry's datetime: Open-Meteo sends UTC midnight,
    // Met.no midday, so converting to local time would shift Open-Meteo days back by one.
    _drawFc() {
      const box = this._wx && this._wx.days;
      if (!box || !this._config) return;
      const today = this._dkey(new Date()), n = Number(this._config.forecast_days) || 7;
      const days = (this._fc || []).filter((f) => f && String(f.datetime).slice(0, 10) >= today).slice(0, n);
      const put = (html) => { if (html !== this._fcHtml) { this._fcHtml = html; box.innerHTML = html; } }; // unchanged: keep the DOM
      if (!days.length) { put(`<div class="wnone">${this._fc ? "No forecast" : "Loading forecast…"}</div>`); return; }
      const lang = (this._hass && this._hass.locale && this._hass.locale.language) || navigator.language;
      const r = (v) => (typeof v === "number" ? `${Math.round(v)}°` : "");
      put(days.map((f) => {
        const k = String(f.datetime).slice(0, 10), m = COND[f.condition] || ["mdi:weather-cloudy"];
        let dn = "Today";
        if (k !== today) {
          try { dn = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" }).format(new Date(k + "T12:00:00Z")); } catch (e) { dn = k.slice(5); }
        }
        const mm = typeof f.precipitation === "number" && f.precipitation >= 0.2
          ? `<ha-icon icon="mdi:water-outline"></ha-icon>${Math.round(f.precipitation * 10) / 10} mm` : "";
        return `<div class="wd${k === today ? " today" : ""}"><div class="dn">${dn}</div><ha-icon icon="${m[0]}"></ha-icon>`
          + `<div class="hi">${r(f.temperature)}</div><div class="lo">${r(f.templow)}</div><div class="pp">${mm}</div></div>`;
      }).join(""));
    }

    _setScene(kind) {
      if (kind === this._kind) return;
      this._kind = kind;
      this._draw = makeScene(kind);
      if (this._config.animations === false) this._frame(performance.now(), true);
      else this._startLoop();
    }

    // sun position: computed from HA's latitude/longitude; falls back to sun.sun attributes
    _sun() {
      const now = Date.now();
      if (this._sunAt && now - this._sunAt < 20000) return this._sunPos;
      const h = this._hass, c = h && h.config;
      let p;
      if (c && typeof c.latitude === "number" && typeof c.longitude === "number") p = solar(now, c.latitude, c.longitude);
      else {
        const s = h && h.states[this._config.sun], a = (s && s.attributes) || {};
        p = { el: typeof a.elevation === "number" ? a.elevation : (s && s.state === "below_horizon" ? -20 : 30), az: typeof a.azimuth === "number" ? a.azimuth : 180 };
      }
      this._sunAt = now; this._sunPos = p;
      return p;
    }

    // moon position and phase from HA's latitude/longitude, day or night; without them it sits top right at night
    _moon() {
      const now = Date.now();
      if (this._moonAt && now - this._moonAt < 20000) return this._moonPos;
      const c = this._hass && this._hass.config;
      let m;
      if (c && typeof c.latitude === "number" && typeof c.longitude === "number") {
        m = lunar(now, c.latitude, c.longitude); m.rot = litSide(m, this._sun());
      } else {
        m = { P: moonEq(j2k(now)).P }; m.rot = m.P < 0.5 ? 0 : Math.PI;
      }
      this._moonAt = now; this._moonPos = m;
      return m;
    }

    _startLoop() {
      if (!this._root || !this._draw || this._raf || !this.isConnected) return;
      this._last = performance.now(); this._acc = 0; this._smpT = 0;
      if (this._config.animations === false) { this._frame(this._last, true); return; }
      const loop = (now) => { this._raf = requestAnimationFrame(loop); this._frame(now, false); };
      this._raf = requestAnimationFrame(loop);
    }

    _frame(now, force) {
      if (!this._draw || !this._cv) return;
      let dt = (now - this._last) / 1000; this._last = now;
      if (dt > 0.25) dt = 0.25;
      if (!force) {
        // camera or weather page showing, or a swipe or slide under way: skip the sky (the slide gets the CPU)
        if (this._page !== 0 || this._swiping || this._sliding) return;
        this._acc += dt;
        if (this._acc < 1 / ((Number(this._config.fps) || 30) + 1)) return;
        dt = this._acc; this._acc = 0;
      }
      const cv = this._cv, s = Math.min(window.devicePixelRatio || 1, Number(this._config.render_scale) || 1);
      const W = Math.round(cv.clientWidth * s), H = Math.round(cv.clientHeight * s);
      if (!W || !H) return;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; this._measure(); }
      const sun = this._sun(), moon = this._moon();
      const e = { W, H, el: sun.el, az: sun.az, day: clamp((sun.el + 5) / 9, 0, 1), night: clamp((-3 - sun.el) / 9, 0, 1) };
      e.sx = skyX(W, sun.az); e.sy = skyY(H, sun.el);
      const mv = e.moon = this._mv || (this._mv = {}), fixed = moon.az == null; // fixed: no home location
      mv.x = fixed ? W * 0.82 : skyX(W, moon.az); mv.y = fixed ? H * 0.2 : skyY(H, moon.el);
      mv.a = fixed ? e.night : clamp((moon.el + 1) / 3, 0, 1); mv.P = moon.P; mv.rot = moon.rot;
      const c = this._ctx;
      c.globalAlpha = 1; c.globalCompositeOperation = "source-over";
      this._draw(c, e, now / 1000, force ? 0 : dt);
      this._smpT -= dt;
      if (force || this._smpT <= 0) { this._smpT = 1; this._contrast(force); }
    }

    // average the light behind each text block and pick dark or light text for it (with hysteresis)
    _contrast(snap) {
      try {
        const g = this._smpCtx;
        g.drawImage(this._cv, 0, 0, SW, SH);
        const d = g.getImageData(0, 0, SW, SH).data, Z = this._zones;
        Object.keys(Z).forEach((k) => {
          const z = Z[k];
          let s = 0, n = 0;
          for (let y = z[1]; y < z[3]; y++) {
            for (let x = z[0]; x < z[2]; x++) {
              const i = (y * SW + x) * 4;
              s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); n++;
            }
          }
          if (!n) return;
          const v = s / n, st = this._cs[k] || (this._cs[k] = { lum: v, dark: false });
          st.lum = snap ? v : st.lum * 0.6 + v * 0.4;
          if (!st.dark && st.lum > 0.24) st.dark = true;
          else if (st.dark && st.lum < 0.17) st.dark = false;
          this._els[k].classList.toggle("dark", st.dark);
        });
      } catch (e) { /* keep current colour */ }
    }

    /* ---- swipe & pages: track = [camera | clock | weather]; page 0 = clock, 1 = camera (swipe right), 2 = weather (swipe left) ---- */
    _bindSwipe() {
      let sx = 0, sy = 0, dx = 0, w = 1, lo = 0, hi = 0, from = 0, active = false, horiz = null;
      const down = (e) => {
        if (!this._config.camera && !this._config.forecast) return;
        active = true; horiz = null; sx = e.clientX; sy = e.clientY; dx = 0;
        // measure once per swipe, not on every move
        w = this._root.clientWidth || 1; from = this._page === 1 ? 0 : this._page === 2 ? -2 * w : -w;
        hi = this._config.camera ? 0 : -w; lo = this._config.forecast ? -2 * w : -w;
      };
      const move = (e) => {
        if (!active) return;
        dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (horiz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
          horiz = Math.abs(dx) > Math.abs(dy);
          if (horiz) {
            this._track.classList.remove("anim");
            if (this._page !== 0) this._frame(performance.now(), true); // the clock is about to show: one fresh sky
            this._swiping = true;
          }
        }
        if (!horiz) return;
        this._track.style.transform = `translate3d(${Math.min(hi, Math.max(lo, from + dx))}px,0,0)`;
      };
      const up = () => {
        if (!active) return;
        active = false; this._swiping = false;
        if (!horiz) { this._showPage(this._page, false); return; } // a tap: stay, and restart the page's timeout
        const th = Math.min(80, w * 0.18);
        let page = this._page;
        if (dx > th) page = page === 2 ? 0 : this._config.camera ? 1 : page;
        else if (dx < -th) page = page === 1 ? 0 : this._config.forecast ? 2 : page;
        this._showPage(page, true);
      };
      const r = this._root;
      r.addEventListener("pointerdown", down);
      r.addEventListener("pointermove", move);
      r.addEventListener("pointerup", up);
      r.addEventListener("pointercancel", up);
      r.addEventListener("pointerleave", up);
      // page dots: shown while the screen is touched, fading out 2.5 s after release
      r.addEventListener("pointerdown", () => { clearTimeout(this._dotsT); this._els.dots.classList.add("show"); });
      const fade = () => { clearTimeout(this._dotsT); this._dotsT = setTimeout(() => this._els.dots.classList.remove("show"), 2500); };
      r.addEventListener("pointerup", fade);
      r.addEventListener("pointercancel", fade);
    }

    // animate: slide (.38 s). While it runs the sky stays still and the camera waits, so the slide gets the CPU.
    _showPage(page, animate) {
      if (!this._track) return;
      const prev = this._page;
      this._page = page;
      if (page === 0 && prev !== 0) this._frame(performance.now(), true); // the sky froze while away: refresh it first
      this._track.classList.toggle("anim", !!animate);
      this._track.style.transform = page === 1 ? "translate3d(0,0,0)" : page === 2 ? "translate3d(-66.6667%,0,0)" : "translate3d(-33.3333%,0,0)";
      clearTimeout(this._back);
      clearTimeout(this._drop);
      clearTimeout(this._slideT);
      this._sliding = !!animate;
      this._slideT = setTimeout(() => {
        this._sliding = false;
        if (this._page === 1) this._openCam();
      }, animate ? 420 : 0);
      if (page === 1) {
        const s = Number(this._config.camera_timeout);
        if (s > 0) this._back = setTimeout(() => this._showPage(0, true), s * 1000);
      } else {
        if (page === 2) {
          this._drawFc(); // re-date the columns (Today, drop past days); no DOM change unless the days changed
          const s = Number(this._config.forecast_timeout);
          if (s > 0) this._back = setTimeout(() => this._showPage(0, true), s * 1000);
        }
        // stop the stream once the slide-out finishes
        this._drop = setTimeout(() => this._closeCam(), animate ? 450 : 0);
      }
    }

    async _openCam() {
      if (this._camCard || this._camLoading || !this._config.camera) return;
      this._camLoading = true;
      try {
        const helpers = await window.loadCardHelpers();
        const card = await helpers.createCardElement({
          type: "picture-entity", entity: this._config.camera, camera_view: "live",
          show_name: false, show_state: false, tap_action: { action: "none" }, hold_action: { action: "none" },
        });
        if (this._page !== 1) return;
        card.hass = this._hass;
        this._campane.innerHTML = `<div class="camclose"><ha-icon icon="mdi:clock-outline"></ha-icon></div><div class="camwrap"></div>`;
        if (this._config.show_camera_name) {
          const name = this._config.camera_name
            || (this._hass.states[this._config.camera] && this._hass.states[this._config.camera].attributes.friendly_name) || "Camera";
          const lb = document.createElement("div");
          lb.className = "camlabel"; lb.innerHTML = "<b></b><span></span>";
          lb.querySelector("span").textContent = name;
          this._campane.insertBefore(lb, this._campane.firstChild);
        }
        this._campane.querySelector(".camclose").addEventListener("click", () => this._showPage(0, true));
        this._campane.querySelector(".camwrap").appendChild(card);
        this._camCard = card;
        this._sizeCam();
      } catch (e) {
        this._campane.innerHTML = `<div class="camhint">Camera unavailable</div>`;
      } finally {
        this._camLoading = false;
      }
    }

    _closeCam() {
      if (this._page === 1) return;
      this._camCard = null;
      const idle = `<div class="camhint">Camera</div>`;
      if (this._campane && this._campane.innerHTML !== idle) this._campane.innerHTML = idle;
    }

    _sizeCam() {
      const wrap = this._campane && this._campane.querySelector(".camwrap");
      if (!wrap) return;
      const W = this._root.clientWidth, H = this._root.clientHeight;
      const a = Number(this._config.camera_aspect) || 4 / 3;
      wrap.style.width = `${Math.min(W, H * a)}px`;
    }
  }

  /* ================= visual editor ================= */
  // ha-form and its selectors are lazy-loaded by HA: opening a built-in card's editor loads them
  function loadHaForm() {
    if (customElements.get("ha-form") && customElements.get("ha-selector")) return Promise.resolve();
    if (!window.loadCardHelpers) return Promise.resolve();
    return window.loadCardHelpers()
      .then((h) => h.createCardElement({ type: "entities", entities: [] }))
      .then((c) => (c && c.constructor && c.constructor.getConfigElement ? c.constructor.getConfigElement() : null))
      .catch(() => null);
  }

  const sensor = { entity: { domain: "sensor" } };
  const num = (min, max, step, unit) => ({ number: { min, max, step, mode: "slider", unit_of_measurement: unit } });
  const box = (min, max, step, unit) => ({ number: { min, max, step, mode: "box", unit_of_measurement: unit } });
  const pick = (opts) => ({ select: { mode: "dropdown", options: opts.map((o) => ({ value: o[0], label: o[1] })) } });
  const section = (name, title, icon, schema) => ({ type: "expandable", name, title, icon, flatten: true, schema });
  const EDITOR_SCHEMA = [
    { name: "weather", required: true, selector: { entity: { domain: "weather" } } },
    { name: "forecast", selector: { entity: { domain: "weather" } } },
    { name: "camera", selector: { entity: { domain: "camera" } } },
    section("appearance", "Appearance", "mdi:palette-outline", [
      { name: "layout", selector: pick([["classic", "Classic (stacked)"], ["header", "Header"], ["footer", "Footer"], ["stack", "Stack"], ["diagonal", "Diagonal"]]) },
      { type: "grid", name: "", flatten: true, schema: [
        { name: "time_format", selector: pick([["auto", "Home Assistant setting"], ["12", "12-hour"], ["24", "24-hour"]]) },
        { name: "show_ampm", selector: { boolean: {} } },
      ] },
      { name: "time_scale", selector: num(0.3, 0.8, 0.01) },
      { name: "font_family", selector: { text: {} } },
      { name: "time_weight", selector: num(100, 900, 100) },
      { name: "time_halo", selector: num(0, 1, 0.05) },
      { name: "time_halo_blur", selector: num(0, 10, 0.5, "vh") },
    ]),
    section("station", "Local weather station", "mdi:weather-partly-rainy", [
      { name: "temperature", selector: sensor },
      { name: "feels_like", selector: sensor },
      { name: "humidity", selector: sensor },
      { name: "wind_speed", selector: sensor },
      { name: "pressure", selector: sensor },
      { name: "rain_rate", selector: sensor },
      { name: "last_rain", selector: sensor },
      { name: "rain_today", selector: sensor },
      { type: "grid", name: "", flatten: true, schema: [
        { name: "rain_window", selector: box(1, 240, 1, "min") },
        { name: "stale_minutes", selector: box(1, 1440, 1, "min") },
      ] },
      { name: "feels_like_icon", selector: { icon: {} } },
    ]),
    section("camera_page", "Camera page", "mdi:cctv", [
      { name: "show_camera_on", selector: { entity: { domain: ["binary_sensor", "input_boolean", "switch"] } } },
      { name: "camera_timeout", selector: box(0, 3600, 1, "s") },
      { type: "grid", name: "", flatten: true, schema: [
        { name: "show_camera_name", selector: { boolean: {} } },
        { name: "camera_name", selector: { text: {} } },
      ] },
      { name: "camera_aspect", selector: box(0.5, 3, 0.01) },
    ]),
    section("weather_page", "Weather page", "mdi:calendar-week", [
      { name: "forecast_days", selector: num(1, 10, 1) },
      { name: "forecast_timeout", selector: box(0, 3600, 1, "s") },
    ]),
    section("weather_alerts", "Weather alerts", "mdi:alert-outline", [
      { name: "alerts", selector: pick([["off", "Off"], ["environment_canada", "Environment Canada"], ["entity", "Home Assistant entities"]]) },
      { name: "alert_entities", selector: { entity: { multiple: true } } },
      { name: "alerts_refresh", selector: box(60, 86400, 60, "s") },
    ]),
    section("performance", "Performance", "mdi:speedometer", [
      { name: "animations", selector: { boolean: {} } },
      { name: "fps", selector: num(5, 60, 1) },
      { name: "render_scale", selector: num(0.5, 2, 0.25) },
    ]),
  ];
  const EDITOR_LABELS = {
    weather: "Weather entity (sky and current conditions)", forecast: "Forecast entity (weather page)", camera: "Camera",
    appearance: "Appearance", station: "Local weather station", camera_page: "Camera page", weather_page: "Weather page",
    weather_alerts: "Weather alerts", performance: "Performance",
    layout: "Layout", time_format: "Time format", show_ampm: "Show AM/PM", time_scale: "Time size",
    font_family: "Font (CSS font-family)", time_weight: "Time font weight", time_halo: "Halo strength", time_halo_blur: "Halo blur",
    temperature: "Temperature", feels_like: "Feels like", humidity: "Humidity", wind_speed: "Wind speed", pressure: "Pressure",
    rain_rate: "Rain rate (mm/h)", last_rain: "Last rain (timestamp)", rain_today: "Rain today",
    rain_window: "Rainy for", stale_minutes: "Ignore readings older than", feels_like_icon: "Feels-like icon",
    show_camera_on: "Open the camera when this turns on", camera_timeout: "Back to the clock after", show_camera_name: "Show name",
    camera_name: "Name", camera_aspect: "Aspect ratio (width / height)",
    forecast_days: "Days", forecast_timeout: "Back to the clock after",
    alerts: "Source", alert_entities: "Alert entities", alerts_refresh: "Environment Canada check interval",
    animations: "Animate the sky", fps: "Frame rate cap", render_scale: "Render scale",
  };
  const EDITOR_HELPERS = {
    forecast: "Swipe left on the clock to open it.",
    camera: "Swipe right on the clock to open it.",
    time_scale: "Height as a share of the screen; the width of the screen caps it.",
    time_halo: "0 turns the halo off.",
    station: "",
    temperature: "Each station reading replaces the weather entity's while it is fresh.",
    rain_window: "Rainy while the last rain is this recent.",
    camera_timeout: "0 = stay on the camera.", forecast_timeout: "0 = stay on the weather page.",
    alert_entities: "Used when the source is Home Assistant entities, e.g. Meteoalarm or NWS alert sensors.",
    render_scale: "Lower it on slow devices.",
  };
  // values the editor shows when the config leaves them out; equal values are left out of the saved config
  const EDITOR_DEFAULTS = {
    layout: "classic", time_format: "auto", show_ampm: false, font_family: "system-ui, sans-serif", time_weight: 500,
    time_halo: 0.6, time_halo_blur: 6, rain_window: 15, stale_minutes: 20, feels_like_icon: "mdi:human-handsdown",
    camera_timeout: 60, show_camera_name: false, camera_aspect: 1.3333, forecast_days: 7, forecast_timeout: 60,
    alerts: "off", alerts_refresh: 600, animations: true, fps: 30, render_scale: 1,
  };
  const timeScaleDefault = (layout) => (layout === "classic" || !layout ? 0.55 : 0.62);
  const EDITOR_TAG = TAG + "-editor";

  class SmartClockCardEditor extends HTMLElement {
    setConfig(config) {
      this._config = Object.assign({}, config);
      this._draw();
    }

    set hass(hass) {
      this._hass = hass;
      if (this._form) this._form.hass = hass;
    }

    _draw() {
      if (!this._form) {
        this._form = document.createElement("ha-form");
        this._form.computeLabel = (s) => EDITOR_LABELS[s.name] || s.name;
        this._form.computeHelper = (s) => EDITOR_HELPERS[s.name] || "";
        this._form.addEventListener("value-changed", (ev) => { ev.stopPropagation(); this._changed(ev.detail.value); });
        this.appendChild(this._form);
      }
      const data = Object.assign({}, EDITOR_DEFAULTS, this._config);
      data.alerts = alertMode(this._config.alerts);
      if (data.time_scale == null) data.time_scale = timeScaleDefault(data.layout);
      this._form.hass = this._hass;
      this._form.schema = EDITOR_SCHEMA;
      this._form.data = data;
    }

    _changed(value) {
      const out = {}, layout = value.layout || EDITOR_DEFAULTS.layout;
      Object.keys(value).forEach((k) => {
        const v = value[k];
        if (v === "" || v === null || v === undefined || (Array.isArray(v) && !v.length)) return;
        if (k in EDITOR_DEFAULTS && v === EDITOR_DEFAULTS[k]) return;
        if (k === "time_scale" && v === timeScaleDefault(layout)) return;
        out[k] = v;
      });
      this._config = out;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: out }, bubbles: true, composed: true }));
    }
  }

  customElements.define(TAG, SmartClockCard);
  if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, SmartClockCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: TAG, name: "Smart Clock", preview: false,
    description: "Smart-display clock face: time, date and live weather sky, with swipe-to-camera and a forecast page.",
    documentationURL: "https://github.com/huntertran/smart-clock-card",
  });
})();
