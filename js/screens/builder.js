import * as store from '../store.js';
import { editBlock, newBlock, totalSeconds } from '../workouts.js';
import { ask, clock, esc, profile } from '../ui.js';
import { choose } from './home.js';

const FIELDS = [
  ['seconds', 'Time', (s) => (s < 60 ? 10 : 30), clock],
  ['level', 'Resistance', () => 1, String],
  ['low', 'Lowest rpm', () => 5, String],
  ['high', 'Highest rpm', () => 5, String],
];

export default async function builder(root, id, isCurrent) {
  const workout = await store.getWorkout(id);
  if (!isCurrent()) return;
  if (!workout) {
    root.innerHTML = '<h1>Workout not found</h1><a class="button" href="#workouts">All workouts</a>';
    return;
  }
  const { blocks } = workout;
  let open = blocks.length === 1 ? 0 : -1;

  root.innerHTML = `
    <label class="field">Workout name<input id="name" maxlength="40" value="${esc(workout.name)}"></label>
    <div id="chart"></div>
    <ol id="blocks"></ol>
    <button id="add" class="dashed">Add block</button>
    <p class="alert" id="error" role="alert" hidden></p>
    <div class="split"><button id="delete">Delete workout</button><button id="use" class="go">Use this workout</button></div>`;
  const $ = (s) => root.querySelector(s);

  // Every change is saved straight away, so there is no save button.
  async function save() {
    try {
      await store.saveWorkout(workout);
      $('#error').hidden = true;
    } catch (e) {
      $('#error').textContent = `Couldn't save the change. ${e.message}`;
      $('#error').hidden = false;
    }
  }

  const editor = (b) => `
    <div class="editor">
      <label class="field">Block name<input data-name maxlength="24" value="${esc(b.name)}"></label>
      ${FIELDS.map(([key, label, , format]) => `
        <div class="stepper" role="group" aria-label="${label}"><span>${label}</span>
          <button data-step="${key}" data-by="-1" aria-label="${label} down">−</button>
          <output data-value="${key}">${format(b[key])}</output>
          <button data-step="${key}" data-by="1" aria-label="${label} up">+</button></div>`).join('')}
      <div class="tools">
        <button data-do="up" ${open === 0 ? 'disabled' : ''}>Move up</button>
        <button data-do="down" ${open === blocks.length - 1 ? 'disabled' : ''}>Move down</button>
        <button data-do="copy">Duplicate</button>
        <button data-do="remove" ${blocks.length === 1 ? 'disabled' : ''}>Remove</button>
      </div>
    </div>`;

  const heading = (b) => `<span class="name">${esc(b.name)}<small>${b.low}–${b.high} rpm</small></span>
    <span class="level">R${b.level}</span><span>${clock(b.seconds)}</span>`;

  function drawChart() {
    $('#chart').innerHTML = `${profile(workout)}<p>${clock(totalSeconds(workout))} in total</p>`;
    $('#chart .profile').children[open]?.classList.add('on');
  }
  function draw() {
    drawChart();
    $('#blocks').innerHTML = blocks.map((b, i) => `<li class="${i === open ? 'open' : ''}">
      <button class="head" data-open="${i}" aria-expanded="${i === open}">${heading(b)}</button>
      ${i === open ? editor(b) : ''}</li>`).join('');
  }

  $('#blocks').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { open: row, step, by, do: action } = button.dataset;
    if (row !== undefined) {
      open = Number(row) === open ? -1 : Number(row);
      draw();
      root.querySelector(`[data-open="${row}"]`).focus();
      return;
    }
    if (step) {
      const amount = FIELDS.find(([key]) => key === step)[2];
      const now = blocks[open][step];
      // Going down from 1:00 should use the small step.
      const size = amount(by < 0 ? now - 1 : now);
      blocks[open] = editBlock(blocks[open], step, now + by * size);
      // Update in place, so quick taps keep hitting the same button.
      for (const [key, , , format] of FIELDS) $(`[data-value="${key}"]`).textContent = format(blocks[open][key]);
      $('.open .head').innerHTML = heading(blocks[open]);
      drawChart();
    } else {
      if (action === 'up' || action === 'down') {
        const to = open + (action === 'up' ? -1 : 1);
        [blocks[open], blocks[to]] = [blocks[to], blocks[open]];
        open = to;
      } else if (action === 'copy') {
        blocks.splice(open + 1, 0, { ...blocks[open] });
        open += 1;
      } else {
        blocks.splice(open, 1);
        open = -1;
      }
      draw();
      ($(`[data-do="${action}"]:not(:disabled)`) ?? $('.open .head') ?? $('.head')).focus();
    }
    save();
  });
  $('#blocks').addEventListener('change', (event) => {
    if (!('name' in event.target.dataset)) return;
    blocks[open] = editBlock(blocks[open], 'name', event.target.value);
    event.target.value = blocks[open].name;
    $('.open .head').innerHTML = heading(blocks[open]);
    save();
  });
  $('#name').addEventListener('change', (event) => {
    workout.name = event.target.value.trim() || 'Workout';
    event.target.value = workout.name;
    save();
  });
  $('#add').onclick = () => {
    blocks.push(newBlock());
    open = blocks.length - 1;
    draw();
    save();
    $('.open').scrollIntoView({ block: 'nearest' });
  };
  $('#use').onclick = async () => {
    await save();
    if (!$('#error').hidden) return;
    choose(workout.id);
    location.hash = '#home';
  };
  $('#delete').onclick = async () => {
    const answer = await ask(`Delete ${workout.name}?`, 'Rides you did with it stay in History.', [['', 'Keep it'], ['yes', 'Delete', 'danger']]);
    if (answer !== 'yes') return;
    await store.deleteWorkout(workout.id);
    location.hash = '#workouts';
  };
  draw();
}
