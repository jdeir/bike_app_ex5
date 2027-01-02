import * as store from '../store.js';
import { newBlock, newId, totalSeconds } from '../workouts.js';
import { clock, count, esc, profile } from '../ui.js';
import { choose } from './home.js';

export default async function workouts(root, _, isCurrent) {
  const list = await store.listWorkouts();
  if (!isCurrent()) return;
  root.innerHTML = `
    <h1>Workouts</h1>
    <button id="add">New workout</button>
    ${list.map((w) => `<section class="panel" data-id="${esc(w.id)}">
      <div class="between"><h2>${esc(w.name)}</h2><b>${clock(totalSeconds(w))}</b></div>
      ${profile(w)}
      <p>${count(w.blocks.length, 'block')}</p>
      <div class="split">
        <a class="button" href="#edit/${esc(w.id)}" aria-label="Edit ${esc(w.name)}">Edit</a>
        <button class="go" aria-label="Choose ${esc(w.name)}">Choose</button>
      </div></section>`).join('')}`;
  root.querySelector('#add').onclick = async () => {
    const workout = { id: newId(), name: 'New workout', blocks: [newBlock()] };
    await store.saveWorkout(workout);
    location.hash = `#edit/${workout.id}`;
  };
  for (const section of root.querySelectorAll('[data-id]')) {
    section.querySelector('.go').onclick = () => {
      choose(section.dataset.id);
      location.hash = '#home';
    };
  }
}
