# Changelog

## 2.7.0

- The moon moves across the sky at its real position for Home Assistant's home location, day or night, and sets
  below the horizon like the sun. Its phase is worked out from the sun and moon positions, and the lit side faces
  the sun, so the crescent tilts through the night. In daylight it shows faintly, and not while it is close to the
  sun. It appears in clear and partly cloudy skies, as before.
- Without a latitude and longitude in Home Assistant the moon stays at the top right at night, as before.
- Lighter on slow devices: the sun and moon are drawn once into small images and reused until they change, and the
  stars no longer create new colour strings every frame. A clear sky draws about 20–30% faster than in 2.6.3.
- Smoother swipes between the clock, camera and weather pages: the sky stops animating while a finger is on the
  screen and while the page slides, and the camera stream starts once the slide has finished.
- Home Assistant updates that change nothing on screen no longer rewrite the weather page, and opening the weather
  page reuses the forecast columns unless the days changed. The clock text sits on its own layer, so sky frames
  don't repaint it.

## 2.6.3

- `classic`, `stack` and `diagonal`: on tall or narrow screens a long date or weather line scales down to fit instead of
  running off the side. 800×480 and wider screens look the same as before.

## 2.6.2

- The weather alert pill no longer covers the date or the weather. `footer` keeps it at the top, `header` shows it at
  the bottom, and `classic`, `stack` and `diagonal` move down while an alert is showing, with a slightly smaller time.
- `header` and `footer`: the date and weather row can shrink further on tall screens, so the two still don't touch.

## 2.6.1

- `header` and `footer` layouts: on screens narrower than 5:3 the date and the weather scale down so they no longer
  run into each other. 800×480 and wider screens look the same as before.

## 2.6.0

- Visual editor for every option.
- Weather alerts from Home Assistant entities (`alerts: entity`, `alert_entities`), besides Environment Canada.
  `alerts: true` still means Environment Canada.
- `time_format`: `auto`, `12` or `24`.
- New cards start with the `footer` layout.

## 2.5.1

- The card uses the device's `system-ui` font. New option `font_family`.

## 2.5.0

- Bolder time (`time_weight`, default 500) and a soft halo behind it (`time_halo`, `time_halo_blur`) so it reads from
  across the room.

## 2.4.0

- First version in this repository: clock face, live sky, weather page, camera page, Environment Canada alerts.
