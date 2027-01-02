// Workouts and rides, kept in this browser with IndexedDB. Nothing leaves the phone.
import { starters } from './workouts.js';

let opening;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('echelon', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      const workouts = db.createObjectStore('workouts', { keyPath: 'id' });
      for (const w of starters()) workouts.put(w);
      db.createObjectStore('rides', { keyPath: 'id' }); // everything but the samples
      db.createObjectStore('samples'); // by ride id
      db.createObjectStore('draft'); // the ride in progress
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  opening.catch(() => { opening = undefined; });
  return opening;
}

// Runs work(...stores) in one transaction, so a ride and its samples are saved together or not at all.
async function run(names, mode, work) {
  const tx = (await open()).transaction(names, mode);
  const request = work(...names.map((n) => tx.objectStore(n)));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error ?? new Error('Storage failed'));
  });
}

export const listWorkouts = () => run(['workouts'], 'readonly', (s) => s.getAll());
export const getWorkout = (id) => run(['workouts'], 'readonly', (s) => s.get(id));
export const saveWorkout = (w) => run(['workouts'], 'readwrite', (s) => s.put(w));
export const deleteWorkout = (id) => run(['workouts'], 'readwrite', (s) => s.delete(id));

export const listRides = async () =>
  (await run(['rides'], 'readonly', (s) => s.getAll())).sort((a, b) => b.startedAt - a.startedAt);
export const getRide = (id) => run(['rides'], 'readonly', (s) => s.get(id));
export const getSamples = (id) => run(['samples'], 'readonly', (s) => s.get(id));
export const saveRide = (ride, samples) =>
  run(['rides', 'samples', 'draft'], 'readwrite', (rides, all, draft) => {
    rides.put(ride);
    all.put(samples, ride.id);
    draft.clear();
  });
export const deleteRide = (id) =>
  run(['rides', 'samples'], 'readwrite', (rides, all) => {
    rides.delete(id);
    all.delete(id);
  });

export const getDraft = () => run(['draft'], 'readonly', (s) => s.get('ride'));
export const saveDraft = (ride) => run(['draft'], 'readwrite', (s) => s.put(ride.toJSON(), 'ride'));
export const clearDraft = () => run(['draft'], 'readwrite', (s) => s.clear());
