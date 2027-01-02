// Recent Bluetooth messages, for the "Copy report" button when something goes wrong.
const started = Date.now();
const lines = [];

export function log(text) {
  lines.push(`${((Date.now() - started) / 1000).toFixed(1).padStart(7)}  ${text}`);
  if (lines.length > 3000) lines.splice(200, 1); // keep the connection steps at the top
}
export const report = () => ['Echelon app report', navigator.userAgent, '', ...lines].join('\n');
