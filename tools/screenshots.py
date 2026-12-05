#!/usr/bin/env python3
"""Render the README screenshots into images/ with headless Chrome or Edge.

    python tools/screenshots.py

Each shot is the card alone on an 800x480 page with mocked Home Assistant data and a frozen clock.
Weather icons come from the Material Design Icons webfont (jsDelivr), so the page needs internet.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = (ROOT / "smart-clock-card.js").read_text(encoding="utf-8")
WORK = ROOT / "tools" / "shots"
OUT = ROOT / "images"
MDI = "https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.min.css"

# Amsterdam, 5 Dec 2026 (UTC+1): sunrise ~08:35, sunset ~16:30
LOCATION = {"latitude": 52.37, "longitude": 4.9, "time_zone": "Europe/Amsterdam"}
BASE = {"type": "custom:smart-clock-card", "weather": "weather.home", "forecast": "weather.home", "fps": 20}
FORECAST = [
    ("2026-12-05", "partlycloudy", 5, 0, 0), ("2026-12-06", "rainy", 7, 3, 4.2), ("2026-12-07", "cloudy", 6, 2, 0.4),
    ("2026-12-08", "snowy", 1, -3, 2.1), ("2026-12-09", "sunny", 0, -5, 0), ("2026-12-10", "partlycloudy", 2, -2, 0),
    ("2026-12-11", "pouring", 8, 4, 12.5),
]
ALERTS = {
    "binary_sensor.wind_warning": {"state": "on", "attributes": {
        "friendly_name": "Wind warning", "event": "Severe wind warning", "awareness_level": "3; orange; Severe"}},
}
SHOTS = [
    {"file": "clock-day", "at": "2026-12-05T11:45:00Z", "cond": "sunny", "temp": 4, "config": {"layout": "footer"}},
    {"file": "clock-night", "at": "2026-12-05T05:30:00Z", "cond": "clear-night", "temp": -2,
     "config": {"layout": "classic"}},
    {"file": "clock-snow", "at": "2026-12-05T14:10:00Z", "cond": "snowy", "temp": -1,
     "config": {"layout": "footer", "time_format": "24", "alerts": "entity",
                "alert_entities": ["binary_sensor.wind_warning"]}},
    {"file": "weather-page", "at": "2026-12-05T13:30:00Z", "cond": "partlycloudy", "temp": 3,
     "config": {"layout": "footer"}, "page": 2},
]

PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="__MDI__">
<style>html,body{margin:0;width:800px;height:480px;background:#000;overflow:hidden}</style></head><body>
<script>
(function () {
  var RD = Date, T0 = RD.parse(__AT__), R0 = RD.now();
  function FD() {
    var a = Array.prototype.slice.call(arguments);
    if (!(this instanceof FD)) return new RD(RD.now() - R0 + T0).toString();
    return a.length ? new (Function.prototype.bind.apply(RD, [null].concat(a)))() : new RD(RD.now() - R0 + T0);
  }
  FD.prototype = RD.prototype; FD.now = function () { return RD.now() - R0 + T0; }; FD.parse = RD.parse; FD.UTC = RD.UTC;
  window.Date = FD;
  customElements.define("ha-icon", class extends HTMLElement {
    static get observedAttributes() { return ["icon"]; }
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = '<link rel="stylesheet" href="__MDI__"><style>'
        + ':host{display:inline-flex;flex:none;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)}'
        + 'i{font-size:var(--mdc-icon-size,24px);line-height:1}i::before{line-height:1}</style><i></i>';
    }
    attributeChangedCallback() { this.shadowRoot.querySelector("i").className = "mdi " + (this.getAttribute("icon") || "").replace("mdi:", "mdi-"); }
  });
})();
</script>
<script>__SRC__</script>
<script>
(function () {
  var iso = new Date().toISOString(), S = __STATES__, st = {};
  Object.keys(S).forEach(function (k) { st[k] = { entity_id: k, state: S[k].state, attributes: S[k].attributes, last_updated: iso }; });
  var fc = __FORECAST__;
  var LBL = { sunny: "Sunny", "clear-night": "Clear, night", partlycloudy: "Partly cloudy", snowy: "Snowy", cloudy: "Cloudy" };
  var hass = { states: st, config: __LOC__, locale: { language: "en", time_format: "12" },
    formatEntityState: function (e) { return LBL[e.state] || e.state; },
    connection: { subscribeMessage: function (cb) { setTimeout(function () { cb({ forecast: fc }); }, 50); return Promise.resolve(function () {}); } } };
  var card = document.createElement("smart-clock-card");
  card.setConfig(__CONFIG__);
  document.body.appendChild(card);
  card.hass = hass;
  setTimeout(function () { card._fitTime(); if (__PAGE__) card._showPage(__PAGE__, false); }, 800);
})();
</script></body></html>
"""


def js(v):
    return json.dumps(v, ensure_ascii=False).replace("<", "\\u003c")


def browser():
    for p in [shutil.which("chrome"), shutil.which("msedge"), shutil.which("google-chrome"), shutil.which("chromium"),
              r"C:\Program Files\Google\Chrome\Application\chrome.exe",
              r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"]:
        if p and Path(p).exists():
            return p
    sys.exit("no Chrome or Edge found")


def main():
    exe = browser()
    WORK.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    for s in SHOTS:
        states = dict(ALERTS)
        states["weather.home"] = {"state": s["cond"], "attributes": {
            "temperature": s["temp"], "apparent_temperature": s["temp"] - 3, "humidity": 81, "wind_speed": 14,
            "pressure": 1012, "temperature_unit": "°C", "wind_speed_unit": "km/h", "pressure_unit": "hPa"}}
        forecast = [{"datetime": d + "T12:00:00+00:00", "condition": c, "temperature": hi, "templow": lo,
                     "precipitation": p} for d, c, hi, lo, p in FORECAST]
        html = PAGE
        for key, val in {"__MDI__": MDI, "__AT__": js(s["at"]), "__SRC__": SRC, "__STATES__": js(states),
                         "__FORECAST__": js(forecast), "__LOC__": js(LOCATION),
                         "__CONFIG__": js(dict(BASE, **s["config"])), "__PAGE__": str(s.get("page", 0))}.items():
            html = html.replace(key, val)
        page = WORK / (s["file"] + ".html")
        page.write_text(html, encoding="utf-8", newline="\n")
        png = OUT / (s["file"] + ".png")
        subprocess.run([exe, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=800,480",
                        "--virtual-time-budget=5000", f"--screenshot={png}", page.as_uri()],
                       check=True, capture_output=True)
        print(f"wrote {png.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
