# Echelon app

Open it at https://jdeir.github.io/bike_app_ex5/

A web page for Chrome on Android that connects to an Echelon EX-5 and a heart rate watch over Bluetooth.
This first version is a connection test: live cadence, resistance and heart rate, and resistance control.

There is no build step. Any HTTPS host works, for example GitHub Pages. Chrome only allows Bluetooth over HTTPS or on `localhost`.

- `js/echelon.js`: the bike's messages. Bytes checked against [qdomyos-zwift](https://github.com/cagnulein/qdomyos-zwift) and [echbt](https://github.com/snowzach/echbt).
- `js/heartrate.js`: the standard Bluetooth heart rate message.
- `js/link.js`: connecting, timeouts and reconnecting.
- `js/app.js`: the page.

Run the tests with `npm test`.
