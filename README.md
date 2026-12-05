# Smart Clock Card

A clock face for Home Assistant dashboards on small smart displays: big time and date over a live, canvas-drawn sky
with the real sun and moon positions, moon phase, stars, drifting clouds, rain, snow, fog and lightning. Text
switches between light and dark as the sky changes, with a soft halo so the time reads from across the room.

Built on a Lenovo Smart Clock 2 (800×480, Chrome 74 WebView) and works on any dashboard: wall tablets, old phones,
desktop browsers.

- **Clock face:** time, date, temperature, feels-like and weather icon in five layouts.
- **Weather page:** swipe left for current conditions and a daily forecast.
- **Camera page:** swipe right for a camera, or open it automatically when a doorbell or person sensor turns on.
- **Local weather station:** use your own sensors for current conditions instead of the weather service.
- **Weather alerts:** Environment Canada, or any Home Assistant alert entity (Meteoalarm, NWS and others).
- **Visual editor:** every option is in the card editor; no YAML needed.

![Clock face on a sunny day, footer layout](https://raw.githubusercontent.com/huntertran/smart-clock-card/main/images/clock-day.png)

| Night, classic layout | Snow with a weather alert | Weather page |
|---|---|---|
| ![Night sky with the moon](https://raw.githubusercontent.com/huntertran/smart-clock-card/main/images/clock-night.png) | ![Snowfall and a severe wind warning](https://raw.githubusercontent.com/huntertran/smart-clock-card/main/images/clock-snow.png) | ![Current conditions and 7-day forecast](https://raw.githubusercontent.com/huntertran/smart-clock-card/main/images/weather-page.png) |

## Install

### Marketplace (Home Assistant 2026.11 and later) or HACS

Until the card is in the default catalog, add it as a custom repository:

1. **Settings** > **Marketplace** (or **HACS**) > **Add from link** (HACS: ⋮ > **Custom repositories**).
2. Enter `https://github.com/huntertran/smart-clock-card`, type **Dashboard**.
3. Open **Smart Clock Card** and select **Download**, then reload your browser.

<!-- ha-marketplace:exclude-start -->
### Manual

1. Download `smart-clock-card.js` from the [latest release](https://github.com/huntertran/smart-clock-card/releases/latest)
   into `/config/www/`.
2. **Settings** > **Dashboards** > ⋮ > **Resources** > **Add resource**: URL `/local/smart-clock-card.js`, type
   **JavaScript module**.
3. Reload your browser.
<!-- ha-marketplace:exclude-end -->

## Use

Add the card with **Add card** > **Smart Clock**, or in YAML:

```yaml
type: custom:smart-clock-card
weather: weather.home
forecast: weather.home
camera: camera.front_door
layout: footer
```

For a full-screen clock, put it alone in a **Panel** view. On screens up to 1024×640 it also covers Home Assistant's
header (`fullscreen: auto`).

## Options

Only `weather` is required. Everything else is optional and can be set in the visual editor.

### Main

| Option | Default | Description |
|---|---|---|
| `weather` | | Weather entity. Drives the sky and the condition, and gives current readings when no station sensor is set. |
| `forecast` | | Weather entity for the weather page (daily forecast). Leave out to turn the page off. |
| `camera` | | Camera for the camera page. Leave out to turn the page off. |

### Appearance

| Option | Default | Description |
|---|---|---|
| `layout` | `classic` | `classic` (stacked), `header`, `footer`, `stack` or `diagonal`. The last four give the time more room. |
| `time_format` | `auto` | `auto` (your Home Assistant setting), `12` or `24`. |
| `show_ampm` | `false` | Show AM/PM after a 12-hour time. |
| `time_scale` | `0.62` (`0.55` classic) | Time height as a share of the screen. The screen width caps it. |
| `font_family` | `system-ui, sans-serif` | CSS font-family for the card. |
| `time_weight` | `500` | Font weight of the time. `300` is thin, `700` bold. |
| `time_halo` | `0.6` | Strength of the glow behind the time, 0–1. `0` turns it off. |
| `time_halo_blur` | `6` | Glow radius in `vh`. |

### Local weather station

Each sensor set here replaces the weather entity's reading for current conditions while it is fresh. The sky itself
(sun, clouds, snow, fog, lightning) always comes from the weather entity, because stations don't report it.

| Option | Default | Description |
|---|---|---|
| `temperature`, `feels_like`, `humidity`, `wind_speed`, `pressure` | | Sensors. Feels-like shows beside the temperature. |
| `rain_rate` | | Rain rate in mm/h: above 0 shows rain, 7.6 or more shows pouring rain. |
| `last_rain` | | Timestamp of the last rain: rain within `rain_window` counts as raining. |
| `rain_today` | | Shown on the weather page. |
| `rain_window` | `15` | Minutes. |
| `stale_minutes` | `20` | Readings older than this are ignored and the weather entity is used. |
| `feels_like_icon` | `mdi:human-handsdown` | Icon before the feels-like temperature. |

### Camera page

| Option | Default | Description |
|---|---|---|
| `show_camera_on` | | Entity that opens the camera when it turns on, e.g. a doorbell or person sensor. |
| `camera_timeout` | `60` | Seconds before sliding back to the clock. `0` = stay. |
| `show_camera_name` / `camera_name` | `false` | Show a label over the stream. |
| `camera_aspect` | `1.3333` | Width / height of the stream. |

### Weather page

| Option | Default | Description |
|---|---|---|
| `forecast_days` | `7` | Days to show. |
| `forecast_timeout` | `60` | Seconds before sliding back to the clock. `0` = stay. |

### Weather alerts

A pill at the top of the clock shows the most severe active alert, and `+N` for the rest.

| Option | Default | Description |
|---|---|---|
| `alerts` | `off` | `off`, `environment_canada` or `entity`. |
| `alert_entities` | | With `entity`: the entities to watch. |
| `alerts_refresh` | `600` | Seconds between Environment Canada checks. |
| `alerts_latitude`, `alerts_longitude` | HA's home | Location for Environment Canada (YAML only). |

**Environment Canada** reads the public alert feed at `api.weather.gc.ca` for your home location, straight from the
display's browser.

**Entities** work with any integration that exposes alerts as entities. An entity counts as active when it is `on`,
a number above 0, or any other text state (not `off`, `unknown`, `none`...). The text comes from its `event`,
`headline` or `title` attribute, else its name; the colour from `severity`, `awareness_level` or `level`
(minor / moderate = yellow, severe = orange, extreme = red). An `Alerts` or `alerts` list attribute, as NWS-style
sensors have, gives one alert per entry.

```yaml
alerts: entity
alert_entities:
  - binary_sensor.meteoalarm
  - sensor.nws_alerts
```

### Performance

| Option | Default | Description |
|---|---|---|
| `animations` | `true` | `false` redraws the sky once a minute instead of animating it. |
| `fps` | `30` | Animation frame cap. |
| `render_scale` | `1` | Canvas pixels per CSS pixel, capped by the screen's pixel ratio. Lower it on slow devices. |

### Other (YAML only)

| Option | Default | Description |
|---|---|---|
| `fullscreen` | `auto` | `auto` covers Home Assistant's header on screens up to 1024×640; `true` always, `false` never. |
| `sun` | `sun.sun` | Used for the sun position only when Home Assistant has no latitude/longitude. |

## Older devices

The card is written for Chrome 74 and later, so it runs on older WebViews such as the Lenovo Smart Clock 2.

## Development

`python tools/preview.py` builds `tools/preview.html`: the card at 800×480 under four skies and several configs,
with mocked Home Assistant data. Open it in a browser.

`python tools/screenshots.py` renders the README screenshots into `images/` with headless Chrome or Edge.

## View Assist

Planned: an option to take settings from a [View Assist](https://github.com/dinki/View-Assist) device. The card works
in any dashboard; it hasn't been tested inside View Assist's dashboard yet.

## License

[MIT](LICENSE)
