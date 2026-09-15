const Database = require('better-sqlite3');
const path = require('path');
const db = new Database(path.join(__dirname, 'data', 'sports_arts.db'));

const artsEvents = [
  // CATEGORY 1 — FINE ARTS
  { name: 'Pencil Drawing (General - Boys/Girls)' },
  { name: 'Water Colour Painting (General - Boys/Girls)' },
  { name: 'Oil Painting (General - Boys/Girls)' },
  { name: 'Cartoon (General - Boys/Girls)' },
  { name: 'Collage (General - Boys/Girls)' },
  
  // CATEGORY 2 — MUSIC
  { name: 'Classical Music - Boys' },
  { name: 'Classical Music - Girls' },
  { name: 'Light Music - Boys' },
  { name: 'Light Music - Girls' },
  { name: 'Mappilappattu - Boys' },
  { name: 'Mappilappattu - Girls' },

  // CATEGORY 3 — INSTRUMENTAL MUSIC
  { name: 'Violin' },
  { name: 'Guitar' },
  { name: 'Flute' },
  { name: 'Chenda Thayambaka' },
  { name: 'Mridangam' },
  { name: 'Tabla' },

  // CATEGORY 4 — DANCE
  { name: 'Kathakali' },
  { name: 'Ottanthullal - Boys' },
  { name: 'Ottanthullal - Girls' },
  { name: 'Folk Dance - Boys' },
  { name: 'Folk Dance - Girls' },
  { name: 'Bharatanatyam - Boys' },
  { name: 'Bharatanatyam - Girls' },
  { name: 'Kuchipudi' },
  { name: 'Chakyarkoothu' },
  { name: 'Mohiniyattam - Girls' },

  // CATEGORY 5 — LITERARY EVENTS
  { name: 'Speech - Malayalam' },
  { name: 'Speech - English' },
  { name: 'Essay - Malayalam' },
  { name: 'Essay - English' },
  { name: 'Story Writing - Malayalam' },
  { name: 'Story Writing - English' },
  { name: 'Poetry Writing - Malayalam' },
  { name: 'Poetry Writing - English' },

  // CATEGORY 6 — RECITATION
  { name: 'Poetry Recitation - Malayalam - Boys' },
  { name: 'Poetry Recitation - Malayalam - Girls' },
  { name: 'Poetry Recitation - English - Boys' },
  { name: 'Poetry Recitation - English - Girls' },

  // CATEGORY 7 — THEATRE EVENTS
  { name: 'Mono Act - Boys' },
  { name: 'Mono Act - Girls' },
  { name: 'Mimicry - Boys' },
  { name: 'Mimicry - Girls' },
  { name: 'Kathaprasangam (1 Main + 4 Backing)' },

  // CATEGORY 8 — GROUP DANCE
  { name: 'Group Dance - Girls (7 Participants)' },
  { name: 'Thiruvathira - Girls (10 Participants)' },
  { name: 'Margamkali - Girls (7 Participants)' },
  { name: 'Vattappattu - Boys (10 Participants)' },

  // CATEGORY 9 — GROUP EVENTS
  { name: 'Group Song (7 Participants)' },
  { name: 'Instrumental Ensemble (7 Participants)' },
  { name: 'Malayalam Drama (10 Participants)' },
  { name: 'English Drama (10 Participants)' },
  { name: 'Mookabhinaya (7 Participants)' },
  { name: 'Chendamelam (7 Participants)' },
  { name: 'Panchavadyam (7 Participants)' },
  { name: 'Vrindavadyam (7 Participants)' },
  { name: 'Folk Song (6 Participants)' },

  // CATEGORY 10 — TRADITIONAL EVENTS
  { name: 'Parichamuttukali - Boys (8 Participants)' },
  { name: 'Kolkali - Boys (12 Participants)' },
  { name: 'Dafmuttu - Boys (10 Participants)' },
  { name: 'Poorakkali - Boys (12 Participants)' },

  // CATEGORY 11 — PATRIOTIC SONG
  { name: 'Patriotic Song (7 Participants)' }
];

try {
  db.exec('BEGIN TRANSACTION');
  const artsCategory = db.prepare('SELECT id FROM categories WHERE name = ?').get('Arts');
  if (!artsCategory) throw new Error("Arts category not found");

  // Get IDs of old arts events
  const oldEvents = db.prepare(`SELECT id FROM events WHERE category_id = ? AND name IN ('Singing', 'Dance', 'Drawing', 'Elocution', 'Essay Writing', 'Drama')`).all(artsCategory.id);
  const oldEventIds = oldEvents.map(e => e.id);

  if (oldEventIds.length > 0) {
    const placeholders = oldEventIds.map(() => '?').join(',');
    db.prepare(`DELETE FROM event_registrations WHERE event_id IN (${placeholders})`).run(...oldEventIds);
    db.prepare(`DELETE FROM judge_assignments WHERE event_id IN (${placeholders})`).run(...oldEventIds);
    db.prepare(`DELETE FROM scores WHERE event_id IN (${placeholders})`).run(...oldEventIds);
    db.prepare(`DELETE FROM results WHERE event_id IN (${placeholders})`).run(...oldEventIds);
    db.prepare(`DELETE FROM events WHERE id IN (${placeholders})`).run(...oldEventIds);
  }

  const insertEvent = db.prepare(`INSERT INTO events 
    (name, category_id, date, time, venue, max_participants, status, first_place_points, second_place_points, third_place_points) 
    VALUES (?, ?, date('now', '+7 days'), '10:00', 'Main Hall', 50, 'upcoming', 5, 3, 1)`);
  
  artsEvents.forEach(e => {
    insertEvent.run(e.name, artsCategory.id);
  });

  db.exec('COMMIT');
  console.log("Successfully updated Arts events!");
} catch(err) {
  db.exec('ROLLBACK');
  console.error(err);
}
