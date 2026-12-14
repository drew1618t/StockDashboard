const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');

const { createPigeonStore, generateDoseDateTimes } = require('../server/pigeonStore');
const { importExistingPigeonDataIfNeeded } = require('../server/pigeonImport');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-store-'));
}

function cleanupTempDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

test('pigeon store creates rooms, birds, medication schedules, and dose logs', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const room = store.createLocation('Computer Room');
    const bird = store.createBird({
      name: 'Blue',
      species: 'Feral Pigeon',
      current_location_id: room.id,
      status: 'active',
      intake_date: '2026-04-10',
    });

    assert.equal(bird.location_name, 'Computer Room');

    const med = store.createMedication(bird.id, {
      kind: 'supplement',
      name: 'Calcium',
      dosage: 'pinch',
      frequency_per_day: 2,
      start_date: '2026-04-10',
      end_date: '2026-04-11',
    });

    assert.equal(med.kind, 'supplement');
    assert.equal(med.total_doses, 4);
    assert.deepEqual(generateDoseDateTimes(2, '2026-04-10', '2026-04-10'), [
      '2026-04-10 08:00:00',
      '2026-04-10 20:00:00',
    ]);

    const logs = store.listMedicationLogs(med.id);
    store.logDose(med.id, { log_id: logs[0].id });
    const updated = store.getMedicationById(med.id);
    assert.equal(updated.doses_given, 1);

    const stopped = store.updateMedication(med.id, { active: 0 });
    assert.equal(stopped.active, 0);
    assert.equal(store.deleteMedication(med.id), true);
    assert.equal(store.listBirdMedications(bird.id).length, 0);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('pigeon store returns due and overdue room-grouped medication data', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const room = store.createLocation('Computer Room');
    const bird = store.createBird({
      name: 'Neve',
      current_location_id: room.id,
      status: 'active',
    });
    store.createBird({
      name: 'No Med',
      current_location_id: room.id,
      status: 'active',
    });
    store.createBird({
      name: 'Released',
      current_location_id: room.id,
      status: 'released',
    });
    store.createBird({
      name: 'Deceased',
      current_location_id: room.id,
      status: 'deceased',
    });
    const today = new Date();
    const start = today.toISOString().slice(0, 10);
    const med = store.createMedication(bird.id, {
      name: 'Baytril',
      frequency_per_day: 1,
      start_date: start,
      end_date: start,
    });

    store.db.prepare(
      'UPDATE pigeon_medication_logs SET scheduled_datetime = ? WHERE medication_id = ?'
    ).run('2000-01-01 09:00:00', med.id);

    const overdue = store.listDueDoses({ overdue: true });
    assert.equal(overdue.length, 1);
    assert.equal(overdue[0].location_name, 'Computer Room');

    const summary = store.getSummary();
    const roomSummary = summary.roomGroups.find(roomGroup => roomGroup.location_name === 'Computer Room');
    assert.equal(roomSummary.dueDoses.length, 1);
    assert.deepEqual(roomSummary.birds.map(row => row.name), ['Neve', 'No Med']);
    assert.equal(roomSummary.birds.find(row => row.name === 'Neve').medication_state, 'needs_meds');
    assert.equal(roomSummary.birds.find(row => row.name === 'Neve').dueDoses.length, 1);
    assert.equal(roomSummary.birds.find(row => row.name === 'No Med').medication_state, 'no_meds');

    store.logDose(med.id, { log_id: overdue[0].log_id });

    const updatedSummary = store.getSummary();
    const updatedRoom = updatedSummary.roomGroups.find(roomGroup => roomGroup.location_name === 'Computer Room');
    assert.equal(updatedRoom.dueDoses.length, 0);
    assert.equal(updatedRoom.completedDoses.length, 1);
    assert.equal(updatedRoom.completedDoses[0].name, 'Baytril');
    assert.equal(updatedSummary.completedTodayDoses.length, 1);
    assert.equal(updatedRoom.birds.find(row => row.name === 'Neve').medication_state, 'medicated');
    assert.equal(updatedRoom.birds.find(row => row.name === 'Neve').completedDoses.length, 1);

    const undone = store.undoDose(overdue[0].log_id);
    assert.equal(undone.given, 0);
    assert.equal(undone.completed_datetime, null);

    const undoneSummary = store.getSummary();
    const undoneRoom = undoneSummary.roomGroups.find(roomGroup => roomGroup.location_name === 'Computer Room');
    assert.equal(undoneRoom.dueDoses.length, 1);
    assert.equal(undoneRoom.completedDoses.length, 0);
    assert.equal(undoneRoom.birds.find(row => row.name === 'Neve').medication_state, 'needs_meds');
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('expired medications do not count as active or due when the row remains active', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const room = store.createLocation('Recovery');
    const bird = store.createBird({
      name: 'Blue',
      current_location_id: room.id,
      status: 'active',
    });

    const med = store.createMedication(bird.id, {
      name: 'Baytril',
      frequency_per_day: 1,
      start_date: '2000-01-01',
      end_date: '2000-01-02',
    });

    const medDetail = store.getMedicationById(med.id);
    assert.equal(medDetail.active, 1);
    assert.equal(medDetail.overdue_count, 0);

    assert.equal(store.listDueDoses({ overdue: true }).length, 0);
    assert.equal(store.listActiveMedicationsByRoom().length, 0);

    const birds = store.listBirds({});
    assert.equal(birds.find(row => row.id === bird.id).active_med_count, 0);

    const roomRow = store.getLocations().find(row => row.id === room.id);
    assert.equal(roomRow.active_med_count, 0);

    const summary = store.getSummary();
    assert.equal(summary.activeMeds, 0);
    assert.equal(summary.overdueMeds, 0);
    const roomSummary = summary.roomGroups.find(group => group.location_name === 'Recovery');
    assert.equal(roomSummary.activeMeds.length, 0);
    const birdSummary = roomSummary.birds.find(row => row.id === bird.id);
    assert.equal(birdSummary.medication_state, 'no_meds');
    assert.equal(birdSummary.activeMeds.length, 0);
    assert.equal(birdSummary.dueDoses.length, 0);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('pigeon store records explicit weights and keeps initial weight as a synthetic point', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const bird = store.createBird({
      name: 'Pip',
      intake_date: '2026-04-01',
      initial_weight: 45,
      status: 'active',
    });

    let detail = store.getBirdDetail(bird.id);
    assert.deepEqual(detail.weights, [{
      id: null,
      bird_id: bird.id,
      weight_date: '2026-04-01',
      weight_grams: 45,
      created_at: null,
      source: 'initial',
    }]);

    const added = store.addBirdWeight(bird.id, {
      weight_date: '2026-04-03',
      weight_grams: '48.5',
    });
    assert.equal(added.source, 'log');

    detail = store.getBirdDetail(bird.id);
    assert.deepEqual(detail.weights.map(weight => [weight.weight_date, weight.weight_grams, weight.source]), [
      ['2026-04-01', 45, 'initial'],
      ['2026-04-03', 48.5, 'log'],
    ]);

    const deleted = store.deleteBirdWeight(added.id);
    assert.equal(deleted.id, added.id);

    detail = store.getBirdDetail(bird.id);
    assert.deepEqual(detail.weights.map(weight => [weight.weight_date, weight.weight_grams, weight.source]), [
      ['2026-04-01', 45, 'initial'],
    ]);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('explicit weight on intake date replaces the synthetic initial weight point', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const bird = store.createBird({
      name: 'Neve',
      intake_date: '2026-04-02',
      initial_weight: 320,
      status: 'active',
    });

    store.addBirdWeight(bird.id, {
      weight_date: '2026-04-02',
      weight_grams: 322,
    });

    const detail = store.getBirdDetail(bird.id);
    assert.deepEqual(detail.weights.map(weight => [weight.weight_date, weight.weight_grams, weight.source]), [
      ['2026-04-02', 322, 'log'],
    ]);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('pigeon store records sex, egg cycles, and egg predictions for females', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const bird = store.createBird({
      name: 'Pearl',
      sex: 'female',
      intake_date: '2026-04-01',
      status: 'active',
    });

    assert.equal(bird.sex, 'female');

    const firstCycle = store.addBirdEggCycle(bird.id, {
      first_egg_date: '2026-04-01',
      notes: 'First logged cycle.',
    });
    assert.equal(firstCycle.second_egg_date, null);

    let detail = store.getBirdDetail(bird.id);
    assert.equal(detail.eggCycles.length, 1);
    assert.equal(detail.eggPrediction.enabled, true);
    assert.deepEqual(detail.eggPrediction.second_egg, {
      cycle_id: firstCycle.id,
      first_egg_date: '2026-04-01',
      expected_start_date: '2026-04-03',
      expected_end_date: '2026-04-04',
    });
    assert.equal(detail.eggPrediction.next_cycle, null);

    const completedFirst = store.updateEggCycle(firstCycle.id, {
      second_egg_date: '2026-04-02',
    });
    assert.equal(completedFirst.second_egg_date, '2026-04-02');

    store.addBirdEggCycle(bird.id, {
      first_egg_date: '2026-04-30',
      second_egg_date: '2026-05-02',
    });

    detail = store.getBirdDetail(bird.id);
    assert.deepEqual(detail.eggPrediction.intervals_days, [29]);
    assert.deepEqual(detail.eggPrediction.next_cycle, {
      from_cycle_id: detail.eggCycles[1].id,
      last_first_egg_date: '2026-04-30',
      median_cycle_days: 29,
      expected_date: '2026-05-29',
      expected_start_date: '2026-05-27',
      expected_end_date: '2026-05-31',
      interval_count: 1,
    });

    assert.equal(store.addBirdEggCycle(bird.id, {
      first_egg_date: '2026-06-01',
      second_egg_date: '2026-05-31',
    }), null);

    const deleted = store.deleteEggCycle(firstCycle.id);
    assert.equal(deleted.id, firstCycle.id);
    assert.equal(store.getBirdDetail(bird.id).eggCycles.length, 1);

    const unknown = store.updateBird(bird.id, { sex: 'not sure' });
    assert.equal(unknown.sex, 'unknown');
    assert.equal(store.getBirdDetail(bird.id).eggPrediction.enabled, false);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('pigeon store records, updates, and deletes dated notes', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    const bird = store.createBird({
      name: 'Misty',
      intake_date: '2026-04-04',
      status: 'active',
    });

    const note = store.addBirdNote(bird.id, {
      note_date: '2026-04-05',
      note_text: 'Eating well after morning feeding.',
    });

    assert.equal(note.note_date, '2026-04-05');
    assert.equal(note.note_text, 'Eating well after morning feeding.');
    assert.deepEqual(store.getBirdDetail(bird.id).noteLogs.map(row => row.note_text), [
      'Eating well after morning feeding.',
    ]);

    const updated = store.updateBirdNote(note.id, {
      note_date: '2026-04-06',
      note_text: 'Eating well after evening feeding.',
    });
    assert.equal(updated.note_date, '2026-04-06');
    assert.equal(updated.note_text, 'Eating well after evening feeding.');

    assert.equal(store.deleteBirdNote(note.id).id, note.id);
    assert.deepEqual(store.getBirdDetail(bird.id).noteLogs, []);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('all birds list excludes released and deceased birds unless their status is selected', () => {
  const dir = makeTempDir();
  const store = createPigeonStore({ dbPath: path.join(dir, 'pigeons.db') });
  try {
    store.createBird({ name: 'Active', status: 'active' });
    store.createBird({ name: 'Released', status: 'released' });
    store.createBird({ name: 'Deceased', status: 'deceased' });

    assert.deepEqual(store.listBirds({}).map(bird => bird.name), ['Active']);
    assert.deepEqual(store.listBirds({ status: 'deceased' }).map(bird => bird.name), ['Deceased']);
    assert.deepEqual(store.listBirds({ status: 'released' }).map(bird => bird.name), ['Released']);
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});

test('pigeon import migrates old birds, medications, logs, and defaults room to Unassigned', () => {
  const dir = makeTempDir();
  const oldRoot = path.join(dir, 'old-pigeons');
  const oldDbDir = path.join(oldRoot, 'db');
  fs.mkdirSync(oldDbDir, { recursive: true });
  const oldDbPath = path.join(oldDbDir, 'rehab.db');
  const oldDb = new Database(oldDbPath);
  try {
    oldDb.exec(`
      CREATE TABLE birds (
        id INTEGER PRIMARY KEY,
        case_number TEXT,
        name TEXT,
        species TEXT,
        intake_date TEXT,
        location_found TEXT,
        initial_condition TEXT,
        initial_weight REAL,
        status TEXT,
        release_date TEXT,
        death_date TEXT,
        death_cause TEXT,
        notes TEXT,
        breathing TEXT,
        hydration TEXT,
        weight_assessment TEXT,
        injury_type TEXT,
        alert_level TEXT,
        created_at TEXT
      );
      CREATE TABLE medications (
        id INTEGER PRIMARY KEY,
        bird_id INTEGER,
        medication_name TEXT,
        dosage TEXT,
        frequency_per_day INTEGER,
        start_date TEXT,
        end_date TEXT,
        notes TEXT,
        active INTEGER,
        created_at TEXT
      );
      CREATE TABLE medication_logs (
        id INTEGER PRIMARY KEY,
        medication_id INTEGER,
        scheduled_datetime TEXT,
        completed_datetime TEXT,
        given INTEGER,
        notes TEXT
      );
      CREATE TABLE photos (
        id INTEGER PRIMARY KEY,
        bird_id INTEGER,
        photo_path TEXT,
        thumbnail_path TEXT,
        upload_date TEXT,
        description TEXT,
        photo_type TEXT
      );
    `);
    oldDb.prepare(`
      INSERT INTO birds (id, case_number, name, species, intake_date, status)
      VALUES (1, 'BR-1', 'Pip', 'Feral Pigeon', '2026-01-01', 'active')
    `).run();
    oldDb.prepare(`
      INSERT INTO medications (id, bird_id, medication_name, dosage, frequency_per_day, start_date, end_date, active)
      VALUES (2, 1, 'Spartrix', '1 tablet', 1, '2026-01-01', '2026-01-02', 1)
    `).run();
    oldDb.prepare(`
      INSERT INTO medication_logs (id, medication_id, scheduled_datetime, given)
      VALUES (3, 2, '2026-01-01 09:00:00', 0)
    `).run();
  } finally {
    oldDb.close();
  }

  const targetDbPath = path.join(dir, 'target', 'pigeons.db');
  const result = importExistingPigeonDataIfNeeded({
    targetDbPath,
    oldRoot,
    oldDbPath,
    uploadDir: path.join(dir, 'uploads'),
  });

  assert.equal(result.imported, true);
  assert.equal(result.birds, 1);
  assert.equal(result.medications, 1);
  assert.equal(result.medicationLogs, 1);

  const store = createPigeonStore({ dbPath: targetDbPath });
  try {
    const bird = store.getBirdDetail(1);
    assert.equal(bird.name, 'Pip');
    assert.equal(bird.location_name, 'Unassigned');
    assert.equal(bird.medications[0].name, 'Spartrix');
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});


test('leg bands migrate existing birds and preserve identifiers through edits and reopening', () => {
  const dir = makeTempDir();
  const dbPath = path.join(dir, 'pigeons.db');
  let store = createPigeonStore({ dbPath });
  try {
    const existing = store.createBird({ name: 'Resident', status: 'permanent_resident' });
    // Recreate the pre-band schema without changing existing bird data.
    for (const field of ['left_band_color', 'left_band_number', 'right_band_color', 'right_band_number']) {
      store.db.exec(`ALTER TABLE pigeon_birds DROP COLUMN ${field}`);
    }
    store.close();
    store = createPigeonStore({ dbPath });
    assert.equal(store.getBirdById(existing.id).name, 'Resident');
    assert.equal(store.getBirdById(existing.id).left_band_number, null);
    store.updateBird(existing.id, { left_band_color: ' Blue ', left_band_number: '012' });
    store.updateBird(existing.id, { notes: 'Keep band details' });
    const added = store.createBird({
      name: 'New resident', status: 'permanent_resident',
      left_band_color: 'Green', left_band_number: '007',
      right_band_color: 'Yellow', right_band_number: '098',
    });
    store.close();
    store = createPigeonStore({ dbPath });
    assert.equal(store.getBirdById(existing.id).left_band_color, 'Blue');
    assert.equal(store.getBirdById(existing.id).left_band_number, '012');
    assert.equal(store.getBirdById(added.id).left_band_number, '007');
    assert.equal(store.getBirdById(added.id).right_band_color, 'Yellow');
    assert.equal(store.getBirdById(added.id).right_band_number, '098');
    const cleared = store.updateBird(added.id, { right_band_color: '', right_band_number: '' });
    assert.equal(cleared.right_band_color, null);
    assert.equal(cleared.right_band_number, null);
    assert.equal(cleared.left_band_number, '007');
  } finally {
    store.close();
    cleanupTempDir(dir);
  }
});
