#!/usr/bin/env python3
"""Build tools/preview.html: the card at 800x480 under mocked Home Assistant data, one row per sky
(sunny noon, cloudy afternoon, dusk, night) and one column per config. Open the file in a browser.

    python tools/preview.py

Each tile is an iframe with its own viewport, so the card's vh sizes match a real 800x480 screen.
Dates are frozen per row by replacing Date inside the iframe. Weather icons show as circles: there is
no Home Assistant icon set outside HA.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = (ROOT / "smart-clock-card.js").read_text(encoding="utf-8")
OUT = ROOT / "tools" / "preview.html"

# Amsterdam, 5 Dec 2026 (UTC+1): sunrise ~08:35, sunset ~16:30
LOCATION = {"latitude": 52.37, "longitude": 4.9, "time_zone": "Europe/Amsterdam"}
SCENES = [
    {"name": "Sunny noon", "at": "2026-12-05T11:45:00Z", "cond": "sunny", "temp": 4},
    {"name": "Cloudy afternoon", "at": "2026-12-05T13:30:00Z", "cond": "cloudy", "temp": 3},
    {"name": "Dusk", "at": "2026-12-05T16:00:00Z", "cond": "partlycloudy", "temp": 1},
    {"name": "Night", "at": "2026-12-05T20:48:00Z", "cond": "clear-night", "temp": -2},
]
BASE = {"type": "custom:smart-clock-card", "weather": "weather.home", "fullscreen": "auto", "fps": 20}
COLUMNS = [
    {"name": "Footer", "note": "defaults", "config": {"layout": "footer"}},
    {"name": "Classic", "note": "stacked", "config": {"layout": "classic"}},
    {"name": "Header + 24 h", "note": "station + feels-like", "config": {
        "layout": "header", "time_format": "24", "temperature": "sensor.station_temperature",
        "feels_like": "sensor.station_feels_like"}},
    {"name": "Footer + alert", "note": "alerts: entity", "config": {
        "layout": "footer", "alerts": "entity", "alert_entities": ["binary_sensor.wind_warning", "sensor.nws_alerts"]}},
]
STATES = {
    "sensor.station_temperature": {"state": "2.6", "attributes": {"unit_of_measurement": "°C"}},
    "sensor.station_feels_like": {"state": "-1.2", "attributes": {"unit_of_measurement": "°C"}},
    "binary_sensor.wind_warning": {"state": "on", "attributes": {
        "friendly_name": "Wind warning", "event": "Severe wind warning", "awareness_level": "3; orange; Severe"}},
    "sensor.nws_alerts": {"state": "1", "attributes": {
        "friendly_name": "NWS alerts", "Alerts": [{"Event": "Frost advisory", "Severity": "Minor"}]}},
}

PAGE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>smart-clock-card preview</title>
<style>
  body { margin:0; padding:20px 24px 40px; background:#16181d; color:#e8eaed; font:14px/1.45 system-ui,"Segoe UI",Roboto,sans-serif; }
  h1 { font-size:20px; font-weight:600; margin:0 0 4px; }
  p { margin:0 0 14px; color:#9aa0a6; max-width:1000px; }
  .bar { display:flex; align-items:center; gap:10px; margin:0 0 16px; }
  table { border-collapse:separate; border-spacing:10px 8px; margin-left:-10px; }
  th { text-align:left; font-weight:600; font-size:13px; }
  th small { display:block; font-weight:400; color:#9aa0a6; }
  td.scene { color:#bdc1c6; font-size:13px; white-space:nowrap; }
  .tile { overflow:hidden; border-radius:6px; background:#000; box-shadow:0 0 0 1px #2c2f36; }
  .tile iframe { border:0; width:800px; height:480px; transform-origin:0 0; display:block; }
</style></head><body>
<h1>smart-clock-card preview</h1>
<p>Each tile runs the card at 800×480 with mocked Home Assistant data. Weather icons show as circles here.</p>
<div class="bar"><label for="sc">Tile size</label><input id="sc" type="range" min="0.2" max="1" step="0.05" value="0.4"><span id="scv"></span></div>
<table id="grid"></table>
<script>
const SRC = __SRC__, SCENES = __SCENES__, COLUMNS = __COLUMNS__, BASE = __BASE__, STATES = __STATES__, LOC = __LOC__;
function frameDoc(scene, col) {
  const boot = "(function(){var RD=Date,T0=RD.parse(" + JSON.stringify(scene.at) + "),R0=RD.now();"
    + "function FD(){var a=Array.prototype.slice.call(arguments);if(!(this instanceof FD))return new RD(RD.now()-R0+T0).toString();"
    + "return a.length?new (Function.prototype.bind.apply(RD,[null].concat(a)))():new RD(RD.now()-R0+T0);}"
    + "FD.prototype=RD.prototype;FD.now=function(){return RD.now()-R0+T0;};FD.parse=RD.parse;FD.UTC=RD.UTC;window.Date=FD;"
    + "customElements.define('ha-icon',class extends HTMLElement{connectedCallback(){this.style.cssText="
    + "'display:inline-block;flex:none;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px);border:.5vh solid currentColor;border-radius:50%;opacity:.5;box-sizing:border-box';}});})();";
  const states = Object.assign({}, STATES, { "weather.home": { state: scene.cond, attributes: { temperature: scene.temp } } });
  const run = "(function(){var iso=new Date().toISOString(),S=" + JSON.stringify(states) + ",st={};"
    + "Object.keys(S).forEach(function(k){st[k]={entity_id:k,state:S[k].state,attributes:S[k].attributes,last_updated:iso};});"
    + "var hass={states:st,config:" + JSON.stringify(LOC) + ",locale:{language:'en',time_format:'12'}};"
    + "var card=document.createElement('smart-clock-card');card.setConfig(" + JSON.stringify(Object.assign({}, BASE, col.config)) + ");"
    + "document.body.appendChild(card);card.hass=hass;window.__card=card;"
    + "setTimeout(function(){card._fitTime&&card._fitTime();},800);})();";
  return "<!DOCTYPE html><html><head><meta charset='utf-8'><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}</style></head><body>"
    + "<script>" + boot + "<\/script><script>" + SRC + "<\/script><script>" + run + "<\/script></body></html>";
}
const grid = document.getElementById("grid"), head = grid.insertRow(), tiles = [];
head.appendChild(document.createElement("th"));
COLUMNS.forEach(function (c) { const th = document.createElement("th"); th.innerHTML = c.name + "<small>" + c.note + "</small>"; head.appendChild(th); });
SCENES.forEach(function (s) {
  const tr = grid.insertRow(), td0 = tr.insertCell(); td0.className = "scene"; td0.textContent = s.name;
  COLUMNS.forEach(function (c) {
    const box = document.createElement("div"); box.className = "tile";
    const f = document.createElement("iframe"); f.setAttribute("scrolling", "no"); f.title = s.name + " — " + c.name; f.srcdoc = frameDoc(s, c);
    box.appendChild(f); tr.insertCell().appendChild(box); tiles.push({ box: box, f: f });
  });
});
const sc = document.getElementById("sc"), scv = document.getElementById("scv");
function scale() { const k = Number(sc.value); tiles.forEach(function (t) { t.f.style.transform = "scale(" + k + ")"; t.box.style.width = 800 * k + "px"; t.box.style.height = 480 * k + "px"; }); scv.textContent = Math.round(k * 100) + "%"; }
sc.addEventListener("input", scale); scale();
</script></body></html>
"""


def js(v):
    return json.dumps(v, ensure_ascii=False).replace("<", "\\u003c")


html = PAGE
for key, val in {"__SRC__": SRC, "__SCENES__": SCENES, "__COLUMNS__": COLUMNS, "__BASE__": BASE,
                 "__STATES__": STATES, "__LOC__": LOCATION}.items():
    html = html.replace(key, js(val))
OUT.write_text(html, encoding="utf-8", newline="\n")
print(f"wrote {OUT.relative_to(ROOT)}")
