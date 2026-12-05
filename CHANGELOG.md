# Changelog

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
