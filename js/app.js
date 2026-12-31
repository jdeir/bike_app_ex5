// Shows one screen at a time, chosen by the address after the #.
import { session } from './session.js';
import home from './screens/home.js';
import workouts from './screens/workouts.js';
import builder from './screens/builder.js';
import ride from './screens/ride.js';
import history from './screens/history.js';
import summary from './screens/summary.js';

const screens = { home, workouts, edit: builder, riding: ride, history, ride: summary };
const main = document.querySelector('main');
let leave;
let visit = 0;

async function route() {
  const [name, id] = location.hash.slice(1).split('/');
  // The back button must not drop a ride.
  if (session.ride && name !== 'riding') return location.replace('#riding');
  if (!session.ride && name === 'riding') return location.replace('#home');
  const current = ++visit;
  leave?.();
  leave = undefined;
  const root = document.createElement('div');
  root.className = `screen ${name || 'home'}`;
  const isCurrent = () => current === visit;
  main.replaceChildren(root);
  scrollTo(0, 0);
  document.body.classList.toggle('riding', name === 'riding');
  const tab = { edit: 'workouts', ride: 'history' }[name] ?? (name || 'home');
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#${tab}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  try {
    const cleanup = await (screens[name] ?? home)(root, id, isCurrent);
    if (isCurrent()) leave = cleanup;
    else cleanup?.();
  } catch (e) {
    if (isCurrent()) root.textContent = `Something went wrong: ${e.message}`;
    throw e;
  }
}

session.onEnd = (id) => { location.hash = id ? `#ride/${id}` : '#home'; };
addEventListener('hashchange', route);
addEventListener('beforeunload', (e) => { if (session.ride) e.preventDefault(); });
route();
