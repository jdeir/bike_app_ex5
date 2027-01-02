# Echelon rides

Open it at https://jdeir.github.io/bike_app_ex5/ in Chrome on Android. Use "Add to Home screen" to open it like an app.

It connects to an Echelon EX-5 and a heart rate watch over Bluetooth, runs workouts, sets the bike's resistance at each block, and records the ride.
Workouts and rides are stored in that browser only. Clearing the site's data deletes them, so export the rides you want to keep.

There is no build step. Any HTTPS host works. Chrome only allows Bluetooth over HTTPS or on `localhost`.

- `js/echelon.js`, `js/heartrate.js`: the Bluetooth messages. Bytes checked against [qdomyos-zwift](https://github.com/cagnulein/qdomyos-zwift), [echbt](https://github.com/snowzach/echbt) and a real EX-5.
- `js/link.js`, `js/devices.js`: connecting, reconnecting, live readings and resistance control.
- `js/ride.js`: the ride clock, blocks and one sample per second. It also fills in time when Chrome froze the page.
- `js/session.js`: ties the devices to the ride, keeps a safety copy, and saves the ride at the end.
- `js/power.js`: estimates. The bike sends only cadence and resistance, so watts, calories and distance are calculated.
- `js/zones.js`: heart rate zones. `js/progress.js`: the calendar, records and what each ride achieved.
- `js/store.js`, `js/export.js`: storage, and TCX and CSV files.
- `js/screens/`: one file per screen.

The look is inspired by [Red Rock](https://red-rock-bike.vercel.app/), which also supplied the zone names, limits and colors. The desert picture is original.

Run the tests with `npm test`.
