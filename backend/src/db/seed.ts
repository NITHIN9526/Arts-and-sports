import { db } from './database';
import bcrypt from 'bcryptjs';

export function seed() {
  console.log('Seeding database...');
  
  const hash = (pw: string) => bcrypt.hashSync(pw, 10);

  // Settings
  const settings = [
    { key: 'institution_name', value: 'Springfield Academy' },
    { key: 'institution_logo', value: '' },
    { key: 'academic_year', value: '2024-2025' },
    { key: 'first_place_points', value: '5' },
    { key: 'second_place_points', value: '3' },
    { key: 'third_place_points', value: '1' },
    { key: 'participation_points', value: '0' },
    { key: 'max_judges_per_event', value: '5' },
    { key: 'allow_student_self_register', value: 'true' }
  ];
  
  const insertSetting = db.prepare('INSERT INTO system_settings (key, value) VALUES (?, ?)');
  settings.forEach(s => insertSetting.run(s.key, s.value));

  // Users
  const insertUser = db.prepare('INSERT INTO users (username, password_hash, role, must_change_password) VALUES (?, ?, ?, ?)');
  const insertAdmin = db.prepare('INSERT INTO admins (user_id, name) VALUES (?, ?)');
  const insertJudge = db.prepare('INSERT INTO judges (user_id, name) VALUES (?, ?)');
  
  // Superadmin
  const sa = insertUser.run('superadmin', hash('Admin@123'), 'superadmin', 0);
  insertAdmin.run(sa.lastInsertRowid, 'Super Administrator');

  // Admins
  const a1 = insertUser.run('admin1', hash('Admin@123'), 'admin', 0);
  insertAdmin.run(a1.lastInsertRowid, 'Admin One');
  const a2 = insertUser.run('admin2', hash('Admin@123'), 'admin', 0);
  insertAdmin.run(a2.lastInsertRowid, 'Admin Two');

  // Judges
  const judges = [];
  for (let i = 1; i <= 4; i++) {
    const u = insertUser.run(`judge${i}`, hash('Judge@123'), 'judge', 0);
    const j = insertJudge.run(u.lastInsertRowid, `Judge ${i}`);
    judges.push(j.lastInsertRowid);
  }

  // Houses
  const insertHouse = db.prepare('INSERT INTO houses (name, color) VALUES (?, ?)');
  const h1 = insertHouse.run('Red House', '#EF4444');
  const h2 = insertHouse.run('Blue House', '#3B82F6');
  const h3 = insertHouse.run('Green House', '#10B981');
  const h4 = insertHouse.run('Yellow House', '#EAB308');
  const houses = [h1.lastInsertRowid, h2.lastInsertRowid, h3.lastInsertRowid, h4.lastInsertRowid];

  // Categories
  const insertCategory = db.prepare('INSERT INTO categories (name, color, icon) VALUES (?, ?, ?)');
  const cArts = insertCategory.run('Arts', '#8B5CF6', 'palette');
  const cSports = insertCategory.run('Sports', '#10B981', 'trophy');
  const cTrack = insertCategory.run('Track & Field', '#F59E0B', 'zap');

  // Events
  const insertEvent = db.prepare(`INSERT INTO events 
    (name, category_id, date, time, venue, max_participants, status, first_place_points, second_place_points, third_place_points) 
    VALUES (?, ?, date('now', '+7 days'), '10:00', 'Main Hall', 50, 'upcoming', 5, 3, 1)`);
  
  const events: (number | bigint)[] = [];
  const artsEvents = [
    'Pencil Drawing (General - Boys/Girls)', 'Water Colour Painting (General - Boys/Girls)', 'Oil Painting (General - Boys/Girls)', 'Cartoon (General - Boys/Girls)', 'Collage (General - Boys/Girls)',
    'Classical Music - Boys', 'Classical Music - Girls', 'Light Music - Boys', 'Light Music - Girls', 'Mappilappattu - Boys', 'Mappilappattu - Girls',
    'Violin', 'Guitar', 'Flute', 'Chenda Thayambaka', 'Mridangam', 'Tabla',
    'Kathakali', 'Ottanthullal - Boys', 'Ottanthullal - Girls', 'Folk Dance - Boys', 'Folk Dance - Girls', 'Bharatanatyam - Boys', 'Bharatanatyam - Girls', 'Kuchipudi', 'Chakyarkoothu', 'Mohiniyattam - Girls',
    'Speech - Malayalam', 'Speech - English', 'Essay - Malayalam', 'Essay - English', 'Story Writing - Malayalam', 'Story Writing - English', 'Poetry Writing - Malayalam', 'Poetry Writing - English',
    'Poetry Recitation - Malayalam - Boys', 'Poetry Recitation - Malayalam - Girls', 'Poetry Recitation - English - Boys', 'Poetry Recitation - English - Girls',
    'Mono Act - Boys', 'Mono Act - Girls', 'Mimicry - Boys', 'Mimicry - Girls', 'Kathaprasangam (1 Main + 4 Backing)',
    'Group Dance - Girls (7 Participants)', 'Thiruvathira - Girls (10 Participants)', 'Margamkali - Girls (7 Participants)', 'Vattappattu - Boys (10 Participants)',
    'Group Song (7 Participants)', 'Instrumental Ensemble (7 Participants)', 'Malayalam Drama (10 Participants)', 'English Drama (10 Participants)', 'Mookabhinaya (7 Participants)', 'Chendamelam (7 Participants)', 'Panchavadyam (7 Participants)', 'Vrindavadyam (7 Participants)', 'Folk Song (6 Participants)',
    'Parichamuttukali - Boys (8 Participants)', 'Kolkali - Boys (12 Participants)', 'Dafmuttu - Boys (10 Participants)', 'Poorakkali - Boys (12 Participants)',
    'Patriotic Song (7 Participants)'
  ];
  const sportsEvents = ['Football', 'Cricket', 'Volleyball', 'Badminton'];
  const trackEvents = ['100m Sprint', '200m Sprint', 'Long Jump', 'High Jump', 'Shot Put', '4x100m Relay'];

  artsEvents.forEach(e => events.push(insertEvent.run(e, cArts.lastInsertRowid).lastInsertRowid));
  sportsEvents.forEach(e => events.push(insertEvent.run(e, cSports.lastInsertRowid).lastInsertRowid));
  trackEvents.forEach(e => events.push(insertEvent.run(e, cTrack.lastInsertRowid).lastInsertRowid));

  // Students
  const insertStudent = db.prepare(`INSERT INTO students 
    (user_id, student_id, prn, name, class_course, division, gender, house_id, chest_number) 
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  
  const students: (number | bigint)[] = [];
  const classes = ['Class 10', 'Class 11', 'Class 12'];
  const divisions = ['A', 'B'];
  const genders = ['male', 'female'];

  for (let i = 1; i <= 15; i++) {
    const num = i.toString().padStart(3, '0');
    const u = insertUser.run(`student${num}`, hash('123'), 'student', 0);
    
    const s = insertStudent.run(
      u.lastInsertRowid,
      `STU2024${num}`,
      `PRN2024${num}`,
      `Student ${i}`,
      classes[i % 3],
      divisions[i % 2],
      genders[i % 2],
      houses[i % 4],
      `C${num}`
    );
    students.push(s.lastInsertRowid);
  }

  // Registrations & Judges Assignments
  const insertReg = db.prepare('INSERT INTO event_registrations (student_id, event_id, status) VALUES (?, ?, ?)');
  const insertJA = db.prepare('INSERT INTO judge_assignments (judge_id, event_id) VALUES (?, ?)');

  // Assign some students to first 5 events
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      insertReg.run(students[i * 2 + j], events[i], 'confirmed');
    }
    // Assign 2 judges to these events
    insertJA.run(judges[0], events[i]);
    insertJA.run(judges[1], events[i]);
  }

  console.log('Seeding completed.');
}
