// Small helpers shared by the screens.
import { totalSeconds } from './workouts.js';

export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const show = (v) => v ?? '–';

export function clock(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export const day = (ms) =>
  new Date(ms).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The workout as bars: width is time, height is resistance.
export function profile(workout) {
  const top = Math.max(...workout.blocks.map((b) => b.level));
  const bars = workout.blocks
    .map((b) => `<i style="flex-grow:${b.seconds};height:${Math.round((b.level / top) * 100)}%"></i>`)
    .join('');
  const label = `${count(workout.blocks.length, 'block')}, ${clock(totalSeconds(workout))}, highest resistance ${top}`;
  return `<div class="profile" role="img" aria-label="${label}">${bars}</div>`;
}

// Asks in a dialog. choices: [[value, label, style]]. Resolves to the value, or '' if dismissed.
export function ask(title, text, choices) {
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
    ${choices.map(([value, label, style = '']) => `<button value="${value}" class="${style}">${esc(label)}</button>`).join('')}</form>`;
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(dialog.returnValue);
    });
  });
}
