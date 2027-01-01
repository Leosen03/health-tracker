import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { addAccounts, allowInvites, createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen und Werte, nur für diese Tests.
const PERSON_A = "00000000-0000-4000-8000-00000000000a";
const PERSON_B = "00000000-0000-4000-8000-00000000000b";
const PERSON_C = "00000000-0000-4000-8000-00000000000c";
const OWN_EXERCISE = "eigen-00000000-0000-4000-8000-0000000000aa-dr-lm-n";
const GARMIN_KEY = Buffer.from("erfundener verschlüsselter Schlüssel").toString("base64");
const signedIn = (sub: string) => ({ sub, role: "authenticated", aal: "aal1" });

type Row = Record<string, unknown>;

/**
 * Für jede Tabelle eine gültige Zeile und eine Änderung. Neue Tabellen müssen hier stehen, sonst scheitert der erste Test.
 * `columns` nennt die lesbaren Spalten, wenn es nicht alle sind.
 */
const TABLES: Record<string, { readable: boolean; columns?: string; row: (person: string) => Row; change: string }> = {
  daily_metrics: {
    readable: true,
    row: (person_id) => ({ person_id, day: "2026-01-15", metric: "steps", source: "apple", value: 100, time_zone: "Europe/Berlin" }),
    change: "value = 1",
  },
  entries: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, occurred_at: "2026-01-15T07:00:00Z", time_zone: "Europe/Berlin", mood: 4, note: "erfunden" }),
    change: "created_at = now()", // Das Ändern eigener Einträge prüft ein eigener Test.
  },
  entry_fields: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, name: "Sauna", type: "boolean" }),
    change: "name = 'x'",
  },
  food_log: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, occurred_at: "2026-01-15T07:00:00Z", time_zone: "Europe/Berlin", name: "Hafermüsli", amount: 60, kcal: 372.5 }),
    change: "name = 'x'", // Das Ändern von Menge und Zeit prüft ein eigener Test.
  },
  workouts: {
    readable: true,
    row: (person_id) => ({
      person_id, id: person_id, started_at: "2026-01-15T17:00:00Z", time_zone: "Europe/Berlin", seconds: 3600, name: "Oberkörper A", program: "gym", goal: "build", kcal: 310,
      sets: JSON.stringify([{ exercise: "bankdruecken", set: 1, reps: 8, weight: 60 }]),
    }),
    change: "name = 'x'",
  },
  workout_pulse: {
    readable: true,
    row: (person_id) => ({ person_id, workout_id: person_id, highest: 150, points: JSON.stringify(Array.from({ length: 10 }, (_, index) => [index * 5, 140])) }),
    change: "highest = 100",
  },
  workout_routes: {
    readable: true,
    row: (person_id) => ({ person_id, workout_id: person_id, climb: 40, points: JSON.stringify([[0, 0, 0, 0], [30, 40, 50, 15]]) }),
    change: "climb = 1",
  },
  training_plans: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, name: "Mein Plan", days: JSON.stringify([{ name: "Tag 1", items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }] }]) }),
    change: "created_at = now()", // Das Ändern eigener Pläne prüft ein eigener Test.
  },
  training_goals: {
    readable: true,
    row: (person_id) => ({ person_id, goal: "keep", steps: 8000, runs: 2, run_minutes: 30 }),
    change: "person_id = person_id", // Das Ändern eigener Ziele prüft ein eigener Test.
  },
  training_exercises: {
    readable: true,
    // Beide Personen haben denselben Schlüssel. Das ist erlaubt.
    row: (person_id) => ({ person_id, key: OWN_EXERCISE, name: "Belt Squat" }),
    change: "created_at = now()", // Das Ändern eigener Übungen prüft ein eigener Test.
  },
  nutrition_goals: {
    readable: true,
    row: (person_id) => ({ person_id, kcal: 2100, water: 2000 }),
    change: "person_id = person_id", // Das Ändern eigener Ziele prüft ein eigener Test.
  },
  foods: {
    readable: true,
    // Beide Personen haben dieselbe Nummer. Das ist erlaubt.
    row: (person_id) => ({ person_id, id: person_id, code: "2001234567893", name: "Hafermüsli", kcal: 372.5 }),
    change: "created_at = now()", // Das Ändern eigener Produkte prüft ein eigener Test.
  },
  recipes: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, name: "Porridge", portions: 2 }),
    change: "created_at = now()", // Das Ändern eigener Rezepte prüft ein eigener Test.
  },
  recipe_items: { // nach recipes, darauf verweist jede Zutat
    readable: true,
    row: (person_id) => ({ person_id, recipe_id: person_id, id: person_id, position: 0, name: "Haferflocken", amount: 80, kcal: 372.5 }),
    change: "name = 'x'",
  },
  recipe_photos: { // nach recipes, zu einem davon gehört jedes Foto
    readable: true,
    row: (person_id) => ({ person_id, recipe_id: person_id, id: person_id, content: "verschlüsselt" }),
    change: "content = 'x'",
  },
  shopping_items: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, name: "Milch" }),
    change: "name = 'x'", // Das Abhaken prüft ein eigener Test.
  },
  garmin_connections: {
    readable: true,
    columns: "id, person_id, time_zone, connected_at, last_try_at, last_success_at, error", // Den Schlüssel liest nur der Server.
    row: (person_id) => ({ person_id, encrypted_key: GARMIN_KEY, time_zone: "Europe/Berlin" }),
    change: "last_try_at = null",
  },
  habits: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, name: "Dehnen", weekly_goal: 3 }),
    change: "created_at = now()", // Das Ändern eigener Gewohnheiten prüft gewohnheiten/tabellen.test.ts.
  },
  habit_checks: { // nach habits, darauf verweist jeder Haken
    readable: true,
    row: (person_id) => ({ person_id, habit_id: person_id, day: "2026-01-15" }),
    change: "day = '2026-01-16'",
  },
  ingest_keys: {
    readable: true,
    row: (person_id) => ({ person_id, key_hash: person_id.slice(-1).repeat(64) }),
    change: "created_at = now()", // Das Sperren prüft ein eigener Test.
  },
  push_devices: {
    readable: true,
    row: (person_id) => ({ person_id, endpoint: `https://web.push.apple.com/${person_id}` }),
    change: "created_at = now()",
  },
  read_keys: {
    readable: true,
    row: (person_id) => ({ person_id, key_hash: person_id.slice(-1).repeat(64) }),
    change: "last_read_at = now()", // Das Sperren prüft ein eigener Test.
  },
  invite_codes: {
    readable: true,
    row: (person_id) => ({ person_id, code_hash: person_id.slice(-1).repeat(64) }),
    change: "used_at = now()", // Einlösen kann nur der Server, siehe SERVER_FUNCTIONS.
  },
  consents: {
    readable: true,
    row: (person_id) => ({ person_id, version: "2027-01-01" }),
    change: "agreed_at = now()",
  },
  reminders: {
    readable: true,
    row: (person_id) => ({ person_id, remind_at: "20:00", time_zone: "Europe/Berlin" }),
    change: "last_day = '2026-01-15'", // Uhrzeit und Zeitzone ändern prüft ein eigener Test.
  },
  health_requests: {
    readable: true,
    row: (person_id) => ({ person_id, metric: "vo2max", day: "2026-01-15" }),
    change: "answered_at = now()",
  },
  health_values: {
    readable: true,
    row: (person_id) => ({ person_id, metric: "heart_rate", source: "apple", day: "2026-01-15", hour: 24, samples: 1, total: 60, minimum: 60, average: 60, maximum: 60, unit: "count/min", time_zone: "Europe/Berlin" }),
    change: "average = 1",
  },
  settings: {
    readable: true,
    row: (person_id) => ({ person_id, watch: "garmin" }),
    change: "person_id = person_id", // Das Ändern der eigenen Uhr prüft ein eigener Test.
  },
  sleep_segments: {
    readable: true,
    row: (person_id) => ({ person_id, start_at: "2026-01-14T22:00:00Z", end_at: "2026-01-14T23:00:00Z", phase: "deep", source: "apple", time_zone: "Europe/Berlin" }),
    change: "phase = 'rem'",
  },
  sync_runs: {
    readable: true,
    row: (person_id) => ({ person_id, accepted_count: 1, rejected_count: 0 }),
    change: "accepted_count = 9",
  },
  weight_entries: {
    readable: true,
    row: (person_id) => ({ person_id, day: "2026-01-15", weight: 80.4, note: "erfunden", details: "{}" }),
    change: "person_id = person_id", // Das Ändern eigener Messungen prüft ein eigener Test.
  },
  weight_photos: {
    readable: true,
    row: (person_id) => ({ person_id, id: person_id, content: "verschlüsselt" }),
    change: "content = 'x'",
  },
  weight_profile: {
    readable: true,
    row: (person_id) => ({ person_id, height: 180, age: 30, goal: 75 }),
    change: "person_id = person_id",
  },
};

/**
 * Diese Tabellen sind für angemeldete Personen ganz verschlossen. Lesen und Ändern geht nur über die Funktionen in OWNER_FUNCTIONS.
 * Neue Tabellen müssen in einer der beiden Listen stehen.
 */
const CLOSED: Record<string, { row: (person: string) => Row; change: string }> = {
  profiles: {
    row: (person_id) => ({ person_id, id: person_id.replace("4000", "4001"), username: `person_${person_id.slice(-1)}`, picture: person_id.replace("4000", "4002"), picture_content: `verschlüsselt von ${person_id.slice(-1)}` }),
    change: "username = 'x_y_z'",
  },
};
const ALL_TABLES = { ...TABLES, ...CLOSED };
const GROUP = "00000000-0000-4000-8000-0000000000aa";
const CHALLENGE = "00000000-0000-4000-8000-0000000000c1";
const ITEM = "00000000-0000-4000-8000-0000000000c2";
/** Auch verschlossen. Hier geht es immer um mehrere Personen, deshalb legt jeder Test seine Zeilen selbst an. */
const SHARED: Record<string, { row: (person: string) => Row; change: string; order: string }> = {
  friendships: { row: (person_a) => ({ person_a, person_b: PERSON_B, requested_by: person_a }), change: "accepted_at = now()", order: "person_a, person_b" },
  groups: { row: (id) => ({ id, name: "Lauftreff", metrics: ["steps"] }), change: "metrics = '{weight}'", order: "id" },
  group_members: { row: (person_id) => ({ group_id: GROUP, person_id, slot: 1 }), change: "joined_at = now()", order: "group_id, slot" },
  challenges: { row: (id) => ({ id, group_id: GROUP, kind: "race", metric: "steps", start_day: "2026-01-12", days: 7, goal: 70000 }), change: "goal = 1", order: "id" },
  challenge_people: { row: (person_id) => ({ challenge_id: CHALLENGE, group_id: GROUP, person_id }), change: "joined_at = now()", order: "challenge_id, person_id" },
  shared_items: { row: (person_id) => ({ id: ITEM, group_id: GROUP, person_id, kind: "plan", source: ITEM, name: "Push", content: { days: [] } }), change: "name = 'x'", order: "id" },
};
/** So heißen die Bereiche beim Herunterladen. Die Mitglieder stehen in ihrer Gruppe, die eigene Teilnahme in ihrer Challenge. „shared_items“ nennt nur selbst Geteiltes. */
const EXPORTED = [...Object.keys(ALL_TABLES), "friendships", "groups", "challenges", "shared_items"];

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase();
});

afterAll(() => db.close());

function insertSql(table: string, row: Row, schema = "public"): [sql: string, params: unknown[]] {
  const places = Object.keys(row).map((_, index) => `$${index + 1}`);
  return [`insert into ${schema}.${table} (${Object.keys(row).join(", ")}) values (${places.join(", ")})`, Object.values(row)];
}

const everything = async (table: string) => (await db.query(`select * from public.${table} order by ${SHARED[table]?.order ?? "person_id"}`)).rows;

beforeEach(async () => {
  await db.exec(`truncate ${Object.keys({ ...ALL_TABLES, ...SHARED }).join(", ")}`);
  await addAccounts(db, [PERSON_A, PERSON_B, PERSON_C]); // Manche Tests löschen eins.
  await allowInvites(db, [PERSON_A, PERSON_B]); // Sonst scheiterten die Angriffe auf invite_codes schon daran.
  for (const [table, { row }] of Object.entries(ALL_TABLES)) {
    for (const person of [PERSON_A, PERSON_B]) await db.query(...insertSql(table, row(person)));
  }
});

test("jede Tabelle ist hier erfasst und hat Zugriffsregeln eingeschaltet", async () => {
  const { rows } = await db.query("select relname as name, relrowsecurity as rules from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') order by relname");
  expect(rows).toEqual(Object.keys({ ...ALL_TABLES, ...SHARED }).sort().map((name) => ({ name, rules: true })));
});

test("jede Zeile hängt am Konto ihrer Person: Ohne Konto entsteht sie nicht, und mit ihm verschwindet sie", async () => {
  // Eine neue Tabelle braucht: person_id uuid not null default public.current_person() references auth.users (id) on delete cascade
  const { rows } = await db.query(`
    select c.relname as name, (select string_agg(f.confrelid::regclass || case f.confdeltype when 'c' then ' cascade' else ' ohne cascade' end, ', ')
      from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and f.conkey = array[a.attnum] and f.convalidated) as target
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'person_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by c.relname`);
  // Mitglieder hängen am Profil und das Profil am Konto.
  const members = ["group_members", "challenge_people", "shared_items"];
  expect(rows).toEqual([...Object.keys(ALL_TABLES), ...members].sort().map((name) => ({ name, target: members.includes(name) ? "profiles cascade" : "auth.users cascade" })));
});

test("eine Strecke hängt nur am eigenen Training, verschwindet mit ihm und hat Grenzen", async () => {
  const good = JSON.stringify([[0, 0, 0, 0], [30, 40, 50, 15]]);
  const run = "00000000-0000-4000-8000-0000000000fe";
  const as = (sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(PERSON_A), sql, params);
  const add = (workout_id: string, points = good, climb: number | null = 40) => as("insert into public.workout_routes (workout_id, climb, points) values ($1, $2, $3)", [workout_id, climb, points]);
  const stored = async () => (await db.query("select person_id from public.workout_routes where workout_id = $1", [run])).rows;
  await db.query(...insertSql("workouts", { ...TABLES.workouts!.row(PERSON_A), id: run }));
  try {
    // Dieselbe Antwort, ob es das Training bei jemand anderem gibt oder gar nicht. Die Strecke von B muss dafür weg, sonst fiele nur ihre Kennung auf.
    await db.query("delete from public.workout_routes where person_id = $1", [PERSON_B]);
    for (const id of [PERSON_B, "00000000-0000-4000-8000-0000000000ff"]) await expect(add(id)).rejects.toThrow("workout_routes_workout_id_person_id_fkey");
    for (const points of ["[]", '"x"', JSON.stringify(Array.from({ length: 301 }, () => [0, 0, 0, 0]))]) await expect(add(run, points), points.slice(0, 20)).rejects.toThrow("workout_routes_points_check");
    await expect(add(run, good, -1)).rejects.toThrow("workout_routes_climb_check");
    await add(run, good, null);
    expect(await stored()).toEqual([{ person_id: PERSON_A }]);
    await as("delete from public.workouts where id = $1", [run]);
    expect(await stored()).toEqual([]);
  } finally {
    await db.query("delete from public.workouts where id = $1", [run]);
    await db.query(...insertSql("workout_routes", TABLES.workout_routes!.row(PERSON_B))).catch(() => {});
  }
});

test("es gibt keine Sichten, die Zugriffsregeln umgehen könnten", async () => {
  const { rows } = await db.query("select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('v', 'm', 'f')");
  expect(rows).toEqual([]);
});

test("der Server hat nur die Rechte, die er braucht", async () => {
  const { rows } = await db.query<{ table: string; rights: string }>(`
    select table_name as table, string_agg(privilege_type, ' ' order by privilege_type) as rights
    from information_schema.role_table_grants where table_schema = 'public' and grantee = 'service_role' group by table_name`);
  expect(Object.fromEntries(rows.map(({ table, rights }) => [table, rights]))).toEqual({
    consents: "INSERT SELECT",
    daily_metrics: "INSERT SELECT UPDATE",
    entries: "INSERT SELECT",
    entry_fields: "INSERT SELECT",
    food_log: "INSERT SELECT",
    foods: "INSERT SELECT",
    garmin_connections: "SELECT",
    habit_checks: "INSERT SELECT",
    habits: "INSERT SELECT",
    health_requests: "INSERT SELECT UPDATE",
    health_values: "DELETE INSERT SELECT",
    ingest_keys: "SELECT",
    nutrition_goals: "INSERT SELECT",
    profiles: "INSERT SELECT",
    push_devices: "DELETE SELECT",
    read_keys: "SELECT",
    recipe_items: "INSERT SELECT",
    recipe_photos: "INSERT SELECT",
    recipes: "INSERT SELECT",
    reminders: "INSERT SELECT",
    settings: "INSERT SELECT",
    shopping_items: "INSERT SELECT",
    sleep_segments: "DELETE INSERT SELECT UPDATE",
    sync_runs: "INSERT SELECT",
    training_exercises: "INSERT SELECT",
    training_goals: "INSERT SELECT",
    training_plans: "INSERT SELECT",
    weight_entries: "INSERT SELECT",
    weight_photos: "INSERT SELECT",
    weight_profile: "INSERT SELECT",
    workout_pulse: "INSERT SELECT",
    workout_routes: "INSERT SELECT",
    workouts: "INSERT SELECT",
  });
});

test("ein angemeldetes Konto darf ganze Tabellen nur lesen und löschen, ohne Anmeldung geht nichts", async () => {
  const { rows } = await db.query(`
    select grantee || ' ' || table_name || ' ' || string_agg(privilege_type, ' ' order by privilege_type) as rights
    from information_schema.role_table_grants where table_schema = 'public' and grantee in ('authenticated', 'anon', 'PUBLIC') group by grantee, table_name order by table_name`);
  expect(rows).toEqual(Object.keys(TABLES).sort().map((table) => ({ rights: `authenticated ${table} ${TABLES[table]!.columns ? "DELETE" : "DELETE SELECT"}` })));
});

test("wo eine Tabelle nicht ganz lesbar ist, stehen die lesbaren Spalten hier, und `select *` scheitert", async () => {
  for (const [table, { columns }] of Object.entries(TABLES).filter(([, { columns }]) => columns)) {
    const { rows } = await db.query<{ name: string }>("select column_name as name from information_schema.column_privileges where table_schema = 'public' and table_name = $1 and grantee = 'authenticated' and privilege_type = 'SELECT'", [table]);
    expect(rows.map(({ name }) => name).sort(), table).toEqual(columns!.split(", ").sort());
    await expect(queryAs(db, "authenticated", signedIn(PERSON_A), `select * from public.${table}`), table).rejects.toThrow("permission denied");
  }
});

test("jede Funktion ist nur für die gedacht, die sie brauchen", async () => {
  const { rows } = await db.query(`
    select proname as name, has_function_privilege('anon', oid, 'execute') as anon,
      has_function_privilege('authenticated', oid, 'execute') as person, has_function_privilege('service_role', oid, 'execute') as server
    from pg_proc where pronamespace = 'public'::regnamespace order by proname`);
  const person = { anon: false, person: true, server: false };
  const server = { anon: false, person: false, server: true };
  const nobody = { anon: false, person: false, server: false };
  expect(rows).toEqual([
    { name: "answer_friend", ...person },
    { name: "answer_invite", ...person },
    { name: "ask_health_values", ...server },
    { name: "compare_group", ...person },
    { name: "connect_garmin", ...person },
    { name: "create_challenge", ...person },
    { name: "create_group", ...person },
    { name: "current_person", ...person },
    { name: "delete_challenge", ...person },
    { name: "delete_my_account", ...person },
    { name: "delete_my_data", ...person },
    { name: "drop_empty_group", ...nobody }, // läuft nur als Trigger
    { name: "export_my_data", ...person },
    { name: "forget_push_devices", ...server },
    { name: "ingest_person", ...server },
    { name: "invite_to_group", ...person },
    { name: "join_challenge", ...person },
    { name: "leave_group", ...person },
    { name: "limit_groups", ...nobody }, // läuft nur als Trigger
    { name: "limit_open_invite_codes", ...nobody }, // läuft nur als Trigger
    { name: "limit_photos", ...nobody }, // läuft nur als Trigger
    { name: "may_invite", ...person },
    { name: "my_challenges", ...person },
    { name: "my_circle", ...person },
    { name: "my_habits", ...person },
    { name: "my_shared_items", ...person },
    { name: "picture_of", ...person },
    { name: "read_values", ...server },
    { name: "redeem_invite_code", ...server },
    { name: "release_invite_code", ...server },
    { name: "remove_friend", ...person },
    { name: "remove_member", ...person },
    { name: "rename_group", ...person },
    { name: "request_friend", ...person },
    { name: "save_garmin", ...server },
    { name: "save_garmin_values", ...server },
    { name: "save_health_values", ...server },
    { name: "save_ingest", ...server },
    { name: "save_recipe", ...person },
    { name: "save_recipe", ...person }, // dieselbe mit Mahlzeit, Dauer und „Vegetarisch“
    { name: "save_recipe_photo", ...person },
    { name: "save_workout_pulse", ...server },
    { name: "search_people", ...person },
    { name: "set_picture", ...person },
    { name: "set_username", ...person },
    { name: "share_item", ...person },
    { name: "take_due_reminders", ...server },
    { name: "take_garmin_connections", ...server },
    { name: "take_shared_item", ...person },
    { name: "withdraw_shared_item", ...person },
  ]);
});

test("ein angemeldetes Konto darf nur diese Spalten schreiben, nie die Person", async () => {
  const { rows } = await db.query(`
    select grantee || ' ' || table_name || ' ' || privilege_type as right, string_agg(column_name, ' ' order by column_name) as columns from information_schema.column_privileges
    where table_schema = 'public' and grantee in ('authenticated', 'anon', 'PUBLIC') and privilege_type <> 'SELECT' group by 1 order by 1`);
  const entry = "alcohol_drinks breathing_minutes caffeine_mg custom drink energy";
  const food = "brand carbohydrates code fat fiber kcal name protein salt saturated_fat sugars unit";
  expect(rows).toEqual([
    { right: "authenticated consents INSERT", columns: "version" },
    { right: "authenticated entries INSERT", columns: `${entry} id meditation_minutes mood note occurred_at stress time_zone` },
    { right: "authenticated entries UPDATE", columns: `${entry} meditation_minutes mood note occurred_at stress time_zone` },
    { right: "authenticated entry_fields INSERT", columns: "id name type" },
    { right: "authenticated entry_fields UPDATE", columns: "archived_at" },
    { right: "authenticated food_log INSERT", columns: "amount carbohydrates fat fiber id kcal meal name occurred_at protein recipe recipe_log salt saturated_fat sugars time_zone unit water" },
    { right: "authenticated food_log UPDATE", columns: "amount occurred_at time_zone" },
    { right: "authenticated foods INSERT", columns: food.replace("fiber", "fiber id") },
    { right: "authenticated foods UPDATE", columns: food },
    { right: "authenticated garmin_connections INSERT", columns: "encrypted_key time_zone" },
    { right: "authenticated habit_checks INSERT", columns: "day habit_id" },
    { right: "authenticated habits INSERT", columns: "id name symbol weekly_goal" },
    { right: "authenticated habits UPDATE", columns: "archived_at name symbol weekly_goal" },
    { right: "authenticated ingest_keys INSERT", columns: "key_hash" },
    { right: "authenticated ingest_keys UPDATE", columns: "revoked_at" },
    { right: "authenticated invite_codes INSERT", columns: "code_hash" },
    { right: "authenticated nutrition_goals INSERT", columns: "carbohydrates fat kcal protein water" },
    { right: "authenticated nutrition_goals UPDATE", columns: "carbohydrates fat kcal protein water" },
    { right: "authenticated push_devices INSERT", columns: "endpoint" },
    { right: "authenticated read_keys INSERT", columns: "key_hash" },
    { right: "authenticated read_keys UPDATE", columns: "revoked_at" },
    { right: "authenticated recipe_items INSERT", columns: "amount carbohydrates fat fiber id kcal name position protein recipe_id salt saturated_fat sugars unit" },
    { right: "authenticated recipe_photos INSERT", columns: "content id recipe_id" },
    { right: "authenticated recipes INSERT", columns: "id name portions" },
    { right: "authenticated recipes UPDATE", columns: "meal minutes name portions vegetarian" },
    { right: "authenticated reminders INSERT", columns: "remind_at time_zone" },
    { right: "authenticated reminders UPDATE", columns: "remind_at time_zone" },
    { right: "authenticated settings INSERT", columns: "home watch" },
    { right: "authenticated settings UPDATE", columns: "home watch" },
    { right: "authenticated shopping_items INSERT", columns: "amount id name unit" },
    { right: "authenticated shopping_items UPDATE", columns: "done" },
    { right: "authenticated training_exercises INSERT", columns: "key name" },
    { right: "authenticated training_exercises UPDATE", columns: "hidden name" },
    { right: "authenticated training_goals INSERT", columns: "goal run_minutes runs steps" },
    { right: "authenticated training_goals UPDATE", columns: "goal run_minutes runs steps" },
    { right: "authenticated training_plans INSERT", columns: "days id name" },
    { right: "authenticated training_plans UPDATE", columns: "days name" },
    { right: "authenticated weight_entries INSERT", columns: "day details note weight" },
    { right: "authenticated weight_entries UPDATE", columns: "day details note weight" },
    { right: "authenticated weight_photos INSERT", columns: "content id" },
    { right: "authenticated weight_profile INSERT", columns: "age goal goal_is_normal height" },
    { right: "authenticated weight_profile UPDATE", columns: "age goal goal_is_normal height" },
    { right: "authenticated workout_pulse INSERT", columns: "highest points workout_id" },
    { right: "authenticated workout_routes INSERT", columns: "climb points workout_id" },
    { right: "authenticated workouts INSERT", columns: "distance_m goal id kcal name program seconds sets started_at time_zone" },
  ]);
});

test("der Server darf an Leseschlüsseln nur den Abruf vermerken", async () => {
  const { rows } = await db.query(`
    select string_agg(column_name, ' ' order by column_name) as columns from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'read_keys' and grantee = 'service_role' and privilege_type <> 'SELECT'`);
  expect(rows).toEqual([{ columns: "last_read_at window_count window_start" }]);
});

test("der Server darf an Erinnerungen nur den Tag vermerken", async () => {
  const { rows } = await db.query(`
    select string_agg(column_name, ' ' order by column_name) as columns from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'reminders' and grantee = 'service_role' and privilege_type = 'UPDATE'`);
  expect(rows).toEqual([{ columns: "last_day" }]);
});

test("der Server darf an der Verbindung mit Garmin nur Versuch und Ergebnis vermerken", async () => {
  const { rows } = await db.query(`
    select string_agg(column_name, ' ' order by column_name) as columns from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'garmin_connections' and grantee = 'service_role' and privilege_type <> 'SELECT'`);
  expect(rows).toEqual([{ columns: "error last_success_at last_try_at" }]);
});

describe("Funktionen mit den Rechten ihres Besitzers", () => {
  const as = (person: string | null, sql: string, params?: unknown[]) => queryAs(db, "authenticated", person ? signedIn(person) : { role: "authenticated" }, sql, params);
  const circle = async (person: string | null) => (await as(person, "select public.my_circle() as data")).rows[0] as { data: Row };
  const idOf = (person: string) => CLOSED.profiles!.row(person).id;
  /** B hat eine offene Anfrage an eine dritte Person. Davon darf A nichts merken und nichts daran ändern. */
  const befriendOthers = async () => {
    await db.query(...insertSql("profiles", CLOSED.profiles!.row(PERSON_C)));
    await db.query("insert into public.friendships (person_a, person_b, requested_by) values ($1, $2, $1)", [PERSON_B, PERSON_C]);
  };
  const NEW_GROUP = "00000000-0000-4000-8000-0000000000ab";
  const groups = async () => [await everything("groups"), await everything("group_members")];
  /** B leitet eine Gruppe und hat C eingeladen. A gehört nicht dazu und kennt höchstens die Kennung. */
  const groupOthers = async () => {
    await befriendOthers();
    await db.query("insert into public.groups (id, name, metrics) values ($1, 'Fremde Gruppe', '{weight}')", [GROUP]);
    await db.query("insert into public.group_members (group_id, person_id, slot, invited_by, joined_at) values ($1, $2, 1, null, now()), ($1, $3, 2, $2, null)", [GROUP, PERSON_B, PERSON_C]);
    return groups();
  };
  const challenges = async () => [await everything("challenges"), await everything("challenge_people")];
  /** In dieser Gruppe hat B eine Challenge gestartet. */
  const challengeOthers = async () => {
    await groupOthers();
    await db.query("insert into public.challenges (id, group_id, kind, metric, start_day, days, goal, created_by) values ($1, $2, 'race', 'steps', current_date, 7, 70000, $3)", [CHALLENGE, GROUP, PERSON_B]);
    await db.query("insert into public.challenge_people (challenge_id, group_id, person_id) values ($1, $2, $3)", [CHALLENGE, GROUP, PERSON_B]);
    return challenges();
  };
  const SOURCE = "00000000-0000-4000-8000-0000000000c3";
  /** In dieser Gruppe teilt B einen eigenen Plan. */
  const shareOthers = async () => {
    await groupOthers();
    await db.query("insert into public.training_plans (id, person_id, name, days) values ($1, $2, 'Push', '[{}]')", [SOURCE, PERSON_B]);
    await db.query(...insertSql("shared_items", { ...SHARED.shared_items!.row(PERSON_B), source: SOURCE }));
    return everything("shared_items");
  };
  /** A kommt dazu, eingeladen oder schon beigetreten. */
  const addA = (joined: boolean) => db.query("insert into public.group_members (group_id, person_id, slot, invited_by, joined_at) values ($1, $2, 3, $3, case when $4 then now() end)", [GROUP, PERSON_A, PERSON_B, joined]);
  const answerOf = async (person: string | null, sql: string, params: unknown[]) => ((await as(person, `select ${sql} as answer`, params)).rows[0] as { answer: unknown }).answer;

  /** Nur diese Funktionen und die in SERVER_FUNCTIONS dürfen an den Zugriffsregeln vorbei. Zu jeder gehört ein Angriff vom Konto A auf das Konto B und einer ohne Person. */
  const OWNER_FUNCTIONS: Record<string, () => Promise<void>> = {
    current_person: async () => {
      const who = (person: string | null) => answerOf(person, "public.current_person()", []);
      // Ein echtes Token zu einem Konto, das es nicht gibt, ist niemand.
      expect([await who(PERSON_A), await who(PERSON_B), await who(null), await who(NEW_GROUP)]).toEqual([PERSON_A, PERSON_B, null, null]);
      // Sie liest die Konten selbst, öffnet sie aber niemandem.
      await expect(as(PERSON_A, "select email from auth.users")).rejects.toThrow("permission denied");
    },
    may_invite: async () => {
      await db.query("update auth.users set raw_app_meta_data = null where id = $1", [PERSON_A]);
      const may = (person: string | null) => answerOf(person, "public.may_invite()", []);
      // B darf, A nicht. Ohne Konto darf niemand, und nach jemand anderem lässt sich nicht fragen.
      expect([await may(PERSON_A), await may(PERSON_B), await may(null), await may(NEW_GROUP)]).toEqual([false, true, false, false]);
      await expect(as(PERSON_A, "select public.may_invite($1)", [PERSON_B])).rejects.toThrow("does not exist");
    },
    delete_my_account: async () => {
      const accounts = async () => (await db.query<{ id: string }>("select id from auth.users order by id")).rows.map(({ id }) => id);
      const before = await groupOthers();
      const everyone = await accounts();
      for (const nobody of [null, NEW_GROUP]) await as(nobody, "select public.delete_my_account()");
      await expect(as(PERSON_A, "select public.delete_my_account($1)", [PERSON_B])).rejects.toThrow("does not exist"); // Wessen Konto, lässt sich nicht angeben.
      expect(await accounts()).toEqual(everyone);
      expect(await everything("profiles")).toHaveLength(3);
      await as(PERSON_A, "select public.delete_my_account()");
      expect(await accounts()).toEqual(everyone.filter((id) => id !== PERSON_A));
      expect(await groups()).toEqual(before);
      for (const table of Object.keys(TABLES)) expect(await everything(table), table).toMatchObject([{ person_id: PERSON_B }]);
    },
    my_circle: async () => {
      const { data } = await circle(PERSON_A);
      const { id, picture } = CLOSED.profiles!.row(PERSON_A);
      await groupOthers();
      const nobody = { friends: [], incoming: [], outgoing: [], groups: [], invitations: [] };
      expect(data).toEqual({ profile: { id, username: "person_a", picture, created_at: expect.any(String) }, ...nobody });
      expect((await circle(PERSON_A)).data).toEqual(data);
      expect((await circle(null)).data).toEqual({ profile: null, ...nobody });
    },
    picture_of: async () => {
      const pictureOf = async (person: string | null, owner: string) => (await as(person, "select public.picture_of($1) as content", [CLOSED.profiles!.row(owner).picture])).rows;
      expect(await pictureOf(PERSON_A, PERSON_A)).toEqual([{ content: "verschlüsselt von a" }]);
      expect(await pictureOf(PERSON_A, PERSON_B)).toEqual([{ content: null }]);
      expect(await pictureOf(null, PERSON_B)).toEqual([{ content: null }]);
      await befriendOthers();
      expect(await pictureOf(PERSON_A, PERSON_B)).toEqual([{ content: null }]);
      expect(await pictureOf(PERSON_A, PERSON_C)).toEqual([{ content: null }]);
      // Eine eigene Freundschaft öffnet nur dieses eine Bild, nicht auch das von Freunden der Freunde.
      await db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values ($1, $2, $1, now())", [PERSON_A, PERSON_C]);
      expect(await pictureOf(PERSON_A, PERSON_C)).toEqual([{ content: CLOSED.profiles!.row(PERSON_C).picture_content }]);
      expect(await pictureOf(PERSON_A, PERSON_B)).toEqual([{ content: null }]);
      // Dasselbe gilt für Gruppen: Die gemeinsame mit C öffnet nicht, was C in einer anderen mit B sieht.
      await db.query("delete from public.friendships");
      await db.query("insert into public.groups (id, name, metrics) values ($1, 'Fremde Gruppe', '{weight}'), ($2, 'Eigene Gruppe', '{steps}')", [GROUP, NEW_GROUP]);
      await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $4, 1, now()), ($1, $5, 2, now()), ($2, $3, 1, now()), ($2, $5, 2, now())", [GROUP, NEW_GROUP, PERSON_A, PERSON_B, PERSON_C]);
      expect(await pictureOf(PERSON_A, PERSON_C)).toEqual([{ content: CLOSED.profiles!.row(PERSON_C).picture_content }]);
      expect(await pictureOf(PERSON_A, PERSON_B)).toEqual([{ content: null }]);
      expect(await pictureOf(null, PERSON_C)).toEqual([{ content: null }]);
    },
    search_people: async () => {
      const search = async (person: string | null, text: string | null) => ((await as(person, "select public.search_people($1) as data", [text])).rows[0] as { data: Row[] }).data;
      // Nur öffentliche Kennung und Name. Kennung des Kontos, Bild und wer mit wem befreundet ist, bleiben verborgen.
      await befriendOthers();
      expect(await search(PERSON_A, "per")).toEqual([{ id: idOf(PERSON_B), username: "person_b" }, { id: idOf(PERSON_C), username: "person_c" }]);
      expect(await search(null, "per")).toEqual([]);
      for (const sly of ["pe", "", "%%%", "___", "per%", "person.", "(per)", "PER", null, " per"]) expect(await search(PERSON_A, sly)).toEqual([]);
    },
    request_friend: async () => {
      const ask = async (person: string | null, id: unknown) => ((await as(person, "select public.request_friend($1) as answer", [id])).rows[0] as { answer: string }).answer;
      await befriendOthers();
      const before = await everything("friendships");
      expect(await ask(null, idOf(PERSON_B))).toBe("no_name");
      expect(await ask(PERSON_A, idOf(PERSON_A))).toBe("gone");
      expect(await ask(PERSON_A, PERSON_B)).toBe("gone"); // Die Kennung des Kontos gilt hier nicht.
      expect(await ask(PERSON_A, null)).toBe("gone");
      expect(await everything("friendships")).toEqual(before);
      // Fragen allein macht keine Freundschaft, auch nicht mehrmals.
      expect([await ask(PERSON_A, idOf(PERSON_B)), await ask(PERSON_A, idOf(PERSON_B))]).toEqual(["asked", "asked"]);
      expect(await everything("friendships")).toEqual([expect.objectContaining({ person_a: PERSON_A, person_b: PERSON_B, requested_by: PERSON_A, accepted_at: null }), ...before]);
    },
    answer_friend: async () => {
      const answer = async (person: string | null, id: unknown, accept: boolean) => ((await as(person, "select public.answer_friend($1, $2) as done", [id, accept])).rows[0] as { done: boolean }).done;
      await befriendOthers();
      const others = await everything("friendships");
      for (const accept of [true, false]) {
        for (const [person, other] of [[PERSON_A, PERSON_B], [PERSON_A, PERSON_C], [null, PERSON_B]] as const) await answer(person, idOf(other), accept);
        expect(await everything("friendships")).toEqual(others);
      }
      // Die eigene Anfrage kann man nicht selbst annehmen und nicht als Empfänger ablehnen.
      await as(PERSON_A, "select public.request_friend($1)", [idOf(PERSON_B)]);
      const before = await everything("friendships");
      expect([await answer(PERSON_A, idOf(PERSON_B), true), await answer(PERSON_A, idOf(PERSON_B), false)]).toEqual([false, false]);
      expect(await everything("friendships")).toEqual(before);
    },
    remove_friend: async () => {
      await befriendOthers();
      const before = await everything("friendships");
      for (const [person, other] of [[PERSON_A, PERSON_B], [PERSON_A, PERSON_C], [null, PERSON_C]] as const) await as(person, "select public.remove_friend($1)", [idOf(other)]);
      expect(await everything("friendships")).toEqual(before);
    },
    set_picture: async () => {
      const set = (person: string | null, picture: unknown, content: string | null) => as(person, "select public.set_picture($1, $2) as saved", [picture, content]);
      const before = (await everything("profiles")) as Row[];
      const NEW = "00000000-0000-4000-8000-0000000000ff";
      await expect(set(PERSON_A, before[1]!.picture, "untergeschoben")).rejects.toThrow("Bild abgelehnt");
      expect((await set(null, NEW, "neu")).rows).toEqual([{ saved: false }]);
      expect((await set(null, null, null)).rows).toEqual([{ saved: false }]);
      expect(await everything("profiles")).toEqual(before);
      expect((await set(PERSON_A, NEW, "neu")).rows).toEqual([{ saved: true }]);
      expect(await everything("profiles")).toEqual([{ ...before[0], picture: NEW, picture_content: "neu" }, before[1]]);
    },
    set_username: async () => {
      const before = await everything("profiles");
      await expect(as(PERSON_A, "select public.set_username('person_b')")).rejects.toMatchObject({ code: "23505", message: "Name vergeben", detail: undefined });
      await expect(as(null, "select public.set_username('neu')")).rejects.toThrow("null value");
      await as(null, "select public.set_username(null)");
      expect(await everything("profiles")).toEqual(before);
      await as(PERSON_A, "select public.set_username('neu')");
      expect(await everything("profiles")).toEqual([{ ...(before[0] as Row), username: "neu" }, before[1]]);
    },
    create_group: async () => {
      const create = (person: string | null, id: string) => answerOf(person, "public.create_group($1, 'Meine', '{weight}')", [id]); // Dieselben Messwerte wie in der fremden Gruppe.
      const before = await groupOthers();
      expect(await create(null, NEW_GROUP)).toBe("no_name");
      // Mit der Kennung einer fremden Gruppe wird niemand Mitglied, auch nicht als Eingeladener.
      await expect(create(PERSON_A, GROUP)).rejects.toMatchObject({ code: "23505", message: "Kennung vergeben", detail: undefined });
      expect(await groups()).toEqual(before);
      await addA(false);
      await expect(create(PERSON_A, GROUP)).rejects.toThrow("Kennung vergeben");
      expect((await everything("group_members"))[2]).toMatchObject({ person_id: PERSON_A, joined_at: null });
    },
    invite_to_group: async () => {
      const invite = (person: string | null, group: string | null, id: unknown) => answerOf(person, "public.invite_to_group($1, $2)", [group, id]);
      const before = await groupOthers();
      // Ob es die Gruppe gibt, ist an der Antwort nicht zu erkennen.
      for (const group of [GROUP, NEW_GROUP, null]) {
        for (const [person, id] of [[PERSON_A, idOf(PERSON_A)], [PERSON_A, idOf(PERSON_C)], [PERSON_A, null], [null, idOf(PERSON_A)]] as const) expect(await invite(person, group, id)).toBe("gone");
      }
      expect(await groups()).toEqual(before);
      // In der eigenen Gruppe: Niemand wird ohne Freundschaft hineingezogen, und die Kennung des Kontos gilt nicht.
      await answerOf(PERSON_A, "public.create_group($1, 'Meine', '{steps}')", [NEW_GROUP]);
      expect([await invite(PERSON_A, NEW_GROUP, idOf(PERSON_B)), await invite(PERSON_A, NEW_GROUP, PERSON_B)]).toEqual(["not_friend", "gone"]);
      expect(await everything("group_members")).toHaveLength(3);
    },
    answer_invite: async () => {
      const answer = (person: string | null, group: string, accept: boolean | null) => answerOf(person, "public.answer_invite($1, $2, '{weight}')", [group, accept]);
      const before = await groupOthers();
      for (const accept of [true, false, null]) {
        for (const person of [PERSON_A, null]) expect(await answer(person, GROUP, accept)).toBe(await answer(person, NEW_GROUP, accept));
      }
      expect(await answer(PERSON_A, GROUP, true)).toBe(false);
      expect(await groups()).toEqual(before);
    },
    leave_group: async () => {
      const before = await groupOthers();
      for (const person of [PERSON_A, null]) await as(person, "select public.leave_group($1)", [GROUP]);
      expect(await groups()).toEqual(before);
    },
    remove_member: async () => {
      const remove = (person: string | null, group: string, id: unknown) => answerOf(person, "public.remove_member($1, $2)", [group, id]);
      const before = await groupOthers();
      // Auch für jemanden, der gar nicht in der Gruppe ist, kommt false. Sonst ließe sich von außen abfragen, wer dabei ist.
      const outside = async (person: string | null) => {
        for (const group of [GROUP, NEW_GROUP]) for (const id of [idOf(PERSON_A), idOf(PERSON_B), idOf(PERSON_C), PERSON_B, null]) expect(await remove(person, group, id)).toBe(false);
      };
      await outside(PERSON_A);
      await outside(null);
      expect(await groups()).toEqual(before);
      await addA(false);
      const invited = await groups();
      await outside(PERSON_A);
      expect(await groups()).toEqual(invited);
      // Ein gewöhnliches Mitglied entfernt weder die Leitung noch die Einladung von jemand anderem.
      expect(await answerOf(PERSON_A, "public.answer_invite($1, true, '{weight}')", [GROUP])).toBe(true);
      const joined = await groups();
      expect([await remove(PERSON_A, GROUP, idOf(PERSON_B)), await remove(PERSON_A, GROUP, idOf(PERSON_C))]).toEqual([false, false]);
      expect(await groups()).toEqual(joined);
    },
    rename_group: async () => {
      const rename = (person: string | null, group: string, name: string | null = "Gekapert") => answerOf(person, "public.rename_group($1, $2)", [group, name]);
      await groupOthers();
      const [before] = await groups();
      const refused = async () => {
        for (const person of [PERSON_A, null]) for (const group of [GROUP, NEW_GROUP]) expect(await rename(person, group)).toBe(false);
        expect(await rename(PERSON_A, GROUP, "")).toBe(false); // Auch ein ungültiger Name verrät nicht, dass es die Gruppe gibt.
      };
      await refused();
      await addA(false);
      await refused();
      expect(await answerOf(PERSON_A, "public.answer_invite($1, true, '{weight}')", [GROUP])).toBe(true);
      await refused();
      expect(await everything("groups")).toEqual(before);
    },
    compare_group: async () => {
      const compare = (person: string | null, group: string | null = GROUP) => answerOf(person, "public.compare_group($1)", [group]);
      const nothing = async (person: string | null) => {
        for (const group of [GROUP, NEW_GROUP, null]) expect(await compare(person, group)).toBeNull();
      };
      await groupOthers();
      expect(await compare(PERSON_B)).toEqual([{ id: idOf(PERSON_B), weight: { value: 80.4, day: "2026-01-15" } }]); // Es gäbe also etwas zu sehen.
      for (const person of [PERSON_A, PERSON_C, null]) await nothing(person); // fremd, nur eingeladen, ohne Anmeldung
      await db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values ($1, $2, $1, now())", [PERSON_A, PERSON_B]);
      await nothing(PERSON_A);
      await addA(false);
      await nothing(PERSON_A);
      // Eine eigene Gruppe, auch zusammen mit B, öffnet nur sich selbst und nur ihre eigenen Messwerte.
      await db.exec("delete from public.group_members where joined_at is null");
      await db.query("insert into public.groups (id, name, metrics) values ($1, 'Eigene Gruppe', '{steps}')", [NEW_GROUP]);
      await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $2, 1, now()), ($1, $3, 2, now())", [NEW_GROUP, PERSON_A, PERSON_B]);
      expect(await compare(PERSON_A)).toBeNull();
      expect((await compare(PERSON_A, NEW_GROUP)) as Row[]).toEqual([PERSON_A, PERSON_B].map((person) => ({ id: idOf(person), steps: expect.any(Object) })));
    },
    my_challenges: async () => {
      const seen = (person: string | null) => answerOf(person, "public.my_challenges()", []);
      await challengeOthers();
      expect(await seen(PERSON_B)).toMatchObject([{ id: CHALLENGE, joined: true, people: [{ id: idOf(PERSON_B) }] }]); // Es gäbe also etwas zu sehen.
      for (const person of [PERSON_A, PERSON_C, null]) expect(await seen(person)).toEqual([]);
      await addA(false);
      expect(await seen(PERSON_A)).toEqual([]);
      await db.query("update public.group_members set joined_at = now() where person_id = $1", [PERSON_A]);
      // Mitglied, aber nicht dabei: Namen ja, Summen nein.
      const [found] = (await seen(PERSON_A)) as { joined: boolean; people: Row[] }[];
      expect(found!.joined).toBe(false);
      expect(found!.people.map((one) => Object.keys(one).sort())).toEqual([["id", "me", "picture", "username"]]);
    },
    create_challenge: async () => {
      const create = (person: string | null, id: string) => answerOf(person, "public.create_challenge($1, $2, 'race', 'steps', 7, 70000)", [id, GROUP]);
      const before = await challengeOthers();
      for (const person of [PERSON_A, PERSON_C, null]) for (const id of [CHALLENGE, NEW_GROUP]) expect(await create(person, id)).toBe("gone");
      await addA(false);
      expect(await create(PERSON_A, NEW_GROUP)).toBe("gone");
      await db.query("update public.group_members set joined_at = now() where person_id = $1", [PERSON_A]);
      await expect(create(PERSON_A, NEW_GROUP)).rejects.toThrow("Challenge abgelehnt"); // Diese Gruppe teilt keine Schritte.
      await db.query("update public.groups set metrics = '{steps}'");
      await expect(create(PERSON_A, CHALLENGE)).rejects.toThrow("Kennung vergeben");
      expect(await challenges()).toEqual(before);
    },
    join_challenge: async () => {
      const join = (person: string | null, id: string | null, wish: boolean | null) => answerOf(person, "public.join_challenge($1, $2, 'steps')", [id, wish]);
      const before = await challengeOthers();
      const refused = async (person: string | null) => {
        for (const id of [CHALLENGE, NEW_GROUP, null]) for (const wish of [true, false, null]) expect(await join(person, id, wish)).toBe(false);
      };
      for (const person of [PERSON_A, PERSON_C, null]) await refused(person);
      await addA(false);
      await refused(PERSON_A);
      expect(await challenges()).toEqual(before);
    },
    my_shared_items: async () => {
      const seen = (person: string | null) => answerOf(person, "public.my_shared_items()", []);
      await shareOthers();
      expect(await seen(PERSON_B)).toMatchObject([{ id: ITEM, by: { id: idOf(PERSON_B) } }]); // Es gäbe also etwas zu sehen.
      for (const person of [PERSON_A, PERSON_C, null]) expect(await seen(person)).toEqual([]);
      await addA(false);
      expect(await seen(PERSON_A)).toEqual([]);
    },
    share_item: async () => {
      const share = (person: string | null, id: string, source = SOURCE) => answerOf(person, "public.share_item($1, $2, 'plan', $3)", [id, GROUP, source]);
      const before = await shareOthers();
      for (const person of [PERSON_A, PERSON_C, null]) for (const id of [ITEM, NEW_GROUP]) expect(await share(person, id)).toBe("gone");
      await addA(false);
      expect(await share(PERSON_A, NEW_GROUP)).toBe("gone");
      await db.query("update public.group_members set joined_at = now() where person_id = $1", [PERSON_A]);
      expect(await share(PERSON_A, NEW_GROUP)).toBe("missing"); // Der Plan gehört B.
      const own = ((await db.query("select id from public.training_plans where person_id = $1", [PERSON_A])).rows[0] as { id: string }).id;
      await expect(share(PERSON_A, ITEM, own)).rejects.toThrow("Kennung vergeben"); // Fremdes ersetzen geht nicht.
      expect(await everything("shared_items")).toEqual(before);
    },
    take_shared_item: async () => {
      const take = (person: string | null) => answerOf(person, "public.take_shared_item($1)", [ITEM]);
      await shareOthers();
      const plans = await everything("training_plans");
      for (const person of [PERSON_A, PERSON_C, null]) expect(await take(person)).toBe("gone");
      await addA(false);
      expect(await take(PERSON_A)).toBe("gone");
      expect(await everything("training_plans")).toEqual(plans);
    },
    withdraw_shared_item: async () => {
      const withdraw = (person: string | null, id: string | null = ITEM) => answerOf(person, "public.withdraw_shared_item($1)", [id]);
      const before = await shareOthers();
      for (const person of [PERSON_A, PERSON_C, null]) for (const id of [ITEM, NEW_GROUP, null]) expect(await withdraw(person, id)).toBe(false);
      await addA(true); // Mitglied, aber weder Leitung noch von A geteilt.
      expect(await withdraw(PERSON_A)).toBe(false);
      expect(await everything("shared_items")).toEqual(before);
    },
    delete_challenge: async () => {
      const remove = (person: string | null, id: string | null = CHALLENGE) => answerOf(person, "public.delete_challenge($1)", [id]);
      const before = await challengeOthers();
      for (const person of [PERSON_A, PERSON_C, null]) for (const id of [CHALLENGE, NEW_GROUP, null]) expect(await remove(person, id)).toBe(false);
      await addA(true); // Mitglied, aber weder Leitung noch gestartet.
      expect(await remove(PERSON_A)).toBe(false);
      expect(await challenges()).toEqual(before);
    },
  };

  /** Ruft die Funktion mit dem Code von B auf: Jedes Konto wird abgewiesen, auch das von B, dem der Code gehört. Danach darf es der Server, und nur dieser Code ändert sich. */
  const attackInvite = async (name: string, change: Row) => {
    const { code_hash } = TABLES.invite_codes!.row(PERSON_B);
    const before = (await everything("invite_codes")) as Row[];
    const call = (role: "authenticated" | "anon" | "service_role", claims: object | null) => queryAs(db, role, claims, `select public.${name}($1) as answer`, [code_hash]);
    for (const claims of [signedIn(PERSON_A), signedIn(PERSON_B), { role: "authenticated" }, null]) await expect(call("authenticated", claims)).rejects.toThrow(`permission denied for function ${name}`);
    await expect(call("anon", null)).rejects.toThrow(`permission denied for function ${name}`);
    expect(await everything("invite_codes")).toEqual(before);
    const { rows } = await call("service_role", null);
    expect(await everything("invite_codes")).toEqual([before[0], { ...before[1], ...change }]);
    return (rows[0] as { answer: unknown }).answer;
  };

  /** Auch diese dürfen an den Zugriffsregeln vorbei, aber nur der Server darf sie ausführen, nie ein angemeldetes Konto. Zu jeder gehört ein Angriff. */
  const SERVER_FUNCTIONS: Record<string, () => Promise<void>> = {
    redeem_invite_code: async () => {
      expect(await attackInvite("redeem_invite_code", { used_at: expect.any(Date) })).toBe("ok");
    },
    release_invite_code: async () => {
      await db.exec("update public.invite_codes set used_at = now()");
      expect(await attackInvite("release_invite_code", { used_at: null })).toBe(true);
    },
  };

  test("es gibt genau die erlaubten, jede mit festem Suchpfad und entweder nur für Angemeldete oder nur für den Server", async () => {
    const { rows } = await db.query(`
      select pronamespace::regnamespace || '.' || proname as name, proconfig as config, has_function_privilege('authenticated', oid, 'execute') as person,
        has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
      from pg_proc where pronamespace not in ('pg_catalog'::regnamespace, 'information_schema'::regnamespace) and prosecdef order by 1`);
    expect(rows).toEqual(Object.keys({ ...OWNER_FUNCTIONS, ...SERVER_FUNCTIONS }).sort().map((name) => ({ name: `public.${name}`, config: ['search_path=""'], person: name in OWNER_FUNCTIONS, anon: false, server: name in SERVER_FUNCTIONS })));
  });

  test.each(Object.entries({ ...OWNER_FUNCTIONS, ...SERVER_FUNCTIONS }))("Angriff auf %s", (_, attack) => attack());
});

describe.each(Object.entries({ ...CLOSED, ...SHARED }))("verschlossen: %s", (table, { row, change }) => {
  test.each([
    ["ohne Anmeldung", "anon", null],
    ["mit eigenem Konto", "authenticated", signedIn(PERSON_A)],
  ] as const)("an den Funktionen vorbei geht nichts, %s", async (_, role, claims) => {
    const before = await everything(table);
    for (const sql of [`select * from public.${table}`, `update public.${table} set ${change}`, `delete from public.${table}`, `truncate public.${table}`]) {
      await expect(queryAs(db, role, claims, sql)).rejects.toThrow("permission denied");
    }
    await expect(queryAs(db, role, claims, ...insertSql(table, row(PERSON_A)))).rejects.toThrow("permission denied");
    expect(await everything(table)).toEqual(before);
  });
});

describe("Freundschaften", () => {
  const idOf = (person: string) => CLOSED.profiles!.row(person).id;
  const call = async (person: string, sql: string, params: unknown[]) => ((await queryAs(db, "authenticated", signedIn(person), `select ${sql} as answer`, params)).rows[0] as { answer: unknown }).answer;
  const ask = (person: string, other: string) => call(person, "public.request_friend($1)", [idOf(other)]);
  const answer = (person: string, other: string, accept: boolean) => call(person, "public.answer_friend($1, $2)", [idOf(other), accept]);
  const remove = (person: string, other: string) => call(person, "public.remove_friend($1)", [idOf(other)]);
  const picture = (person: string, other: string) => call(person, "public.picture_of($1)", [CLOSED.profiles!.row(other).picture]);
  /** Namen je Liste, so wie die Person sie sieht. */
  const seen = async (person: string) => {
    const { friends, incoming, outgoing } = (await call(person, "public.my_circle()", [])) as Record<string, Row[]>;
    return { friends: friends!.map(({ username }) => username), incoming: incoming!.map(({ username }) => username), outgoing: outgoing!.map(({ username }) => username) };
  };
  const nobody = { friends: [], incoming: [], outgoing: [] };

  test("fragen, annehmen, entfernen: beide sehen jeweils dasselbe", async () => {
    expect(await ask(PERSON_A, PERSON_B)).toBe("asked");
    expect(await seen(PERSON_A)).toEqual({ ...nobody, outgoing: ["person_b"] });
    expect(await seen(PERSON_B)).toEqual({ ...nobody, incoming: ["person_a"] });
    expect(await answer(PERSON_B, PERSON_A, true)).toBe(true);
    expect(await seen(PERSON_A)).toEqual({ ...nobody, friends: ["person_b"] });
    expect(await seen(PERSON_B)).toEqual({ ...nobody, friends: ["person_a"] });
    await remove(PERSON_A, PERSON_B);
    for (const person of [PERSON_A, PERSON_B]) expect(await seen(person)).toEqual(nobody);
  });

  test("ablehnen und zurückziehen lässt nichts übrig, danach darf man wieder fragen", async () => {
    await ask(PERSON_B, PERSON_A);
    expect(await answer(PERSON_A, PERSON_B, false)).toBe(true);
    expect(await everything("friendships")).toEqual([]);
    expect(await ask(PERSON_B, PERSON_A)).toBe("asked");
    await remove(PERSON_B, PERSON_A);
    expect(await everything("friendships")).toEqual([]);
    expect(await answer(PERSON_A, PERSON_B, true)).toBe(false);
    expect(await everything("friendships")).toEqual([]);
  });

  test("fragen beide einander, ist das eine Freundschaft und nicht zwei Anfragen", async () => {
    expect([await ask(PERSON_A, PERSON_B), await ask(PERSON_B, PERSON_A), await ask(PERSON_A, PERSON_B)]).toEqual(["asked", "friends", "friends"]);
    expect(await everything("friendships")).toHaveLength(1);
    expect(await seen(PERSON_A)).toEqual({ ...nobody, friends: ["person_b"] });
  });

  test("dasselbe Paar passt nur einmal in die Tabelle, egal wer zuerst steht", async () => {
    const insert = (a: string, b: string, by: string) => db.query("insert into public.friendships (person_a, person_b, requested_by) values ($1, $2, $3)", [a, b, by]);
    await insert(PERSON_A, PERSON_B, PERSON_B);
    await expect(insert(PERSON_A, PERSON_B, PERSON_A)).rejects.toThrow("duplicate key");
    for (const [a, b] of [[PERSON_B, PERSON_A], [PERSON_A, PERSON_A]] as const) await expect(insert(a, b, PERSON_A)).rejects.toThrow("violates check constraint");
    await db.exec("truncate friendships");
    await expect(insert(PERSON_A, PERSON_B, PERSON_C)).rejects.toThrow("violates check constraint");
    await expect(insert(PERSON_A, PERSON_C, PERSON_A)).rejects.toThrow("violates foreign key constraint");
  });

  test("doppelt angenommen bleibt angenommen, ein spätes Ablehnen löst keine Freundschaft", async () => {
    await ask(PERSON_A, PERSON_B);
    expect([await answer(PERSON_B, PERSON_A, true), await answer(PERSON_B, PERSON_A, true)]).toEqual([true, true]);
    expect(await answer(PERSON_B, PERSON_A, false)).toBe(false);
    expect(await seen(PERSON_B)).toEqual({ ...nobody, friends: ["person_a"] });
  });

  test("doppelt abgelehnt ist kein Fehler", async () => {
    await ask(PERSON_A, PERSON_B);
    expect([await answer(PERSON_B, PERSON_A, false), await answer(PERSON_B, PERSON_A, false)]).toEqual([true, true]);
  });

  test("„Entfernen“ lehnt nicht nebenbei eine neue Anfrage der anderen Person ab", async () => {
    await ask(PERSON_B, PERSON_A);
    await remove(PERSON_A, PERSON_B);
    expect(await seen(PERSON_A)).toEqual({ ...nobody, incoming: ["person_b"] });
  });

  test("das Bild sehen beide bei offener Anfrage und als Freunde, danach nicht mehr", async () => {
    const both = async () => [await picture(PERSON_A, PERSON_B), await picture(PERSON_B, PERSON_A)];
    expect(await both()).toEqual([null, null]);
    await ask(PERSON_A, PERSON_B);
    expect(await both()).toEqual(["verschlüsselt von b", "verschlüsselt von a"]);
    await answer(PERSON_B, PERSON_A, true);
    expect(await both()).toEqual(["verschlüsselt von b", "verschlüsselt von a"]);
    await remove(PERSON_B, PERSON_A);
    expect(await both()).toEqual([null, null]);
  });

  test("als Freund sieht man Name, Kennung und Bild, aber weder Konto noch Gesundheitswerte", async () => {
    await ask(PERSON_A, PERSON_B);
    await answer(PERSON_B, PERSON_A, true);
    const { friends } = (await call(PERSON_A, "public.my_circle()", [])) as { friends: Row[] };
    const { id, username, picture: image } = CLOSED.profiles!.row(PERSON_B);
    expect(friends).toEqual([{ id, username, picture: image, since: expect.any(String) }]);
    for (const table of Object.keys(TABLES)) {
      expect((await queryAs(db, "authenticated", signedIn(PERSON_A), `select person_id from public.${table} where person_id <> $1`, [PERSON_A])).rows).toEqual([]);
    }
  });

  test("auch Mitglieder derselben Gruppe lesen in keiner Tabelle fremde Zeilen, nicht einmal mit dem Schalter der alten Freigaben", async () => {
    await db.query("insert into public.groups (id, name, metrics) values ('00000000-0000-4000-8000-0000000000aa', 'Gemeinsam', '{steps,sleep_minutes,resting_hr,hrv_sdnn,hrv_garmin,weight,gym}')");
    await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ('00000000-0000-4000-8000-0000000000aa', $1, 1, now()), ('00000000-0000-4000-8000-0000000000aa', $2, 2, now())", [PERSON_A, PERSON_B]);
    expect(await call(PERSON_A, "public.compare_group($1)", ["00000000-0000-4000-8000-0000000000aa"])).toHaveLength(2); // Gegenprobe: Beide sind dabei.
    for (const table of Object.keys(TABLES)) {
      const { rows } = await queryAs(db, "authenticated", signedIn(PERSON_A), `with s as materialized (select set_config('app.shared', 'on', true)) select person_id from s, public.${table} where person_id <> $1`, [PERSON_A]);
      expect(rows, table).toEqual([]);
    }
  });

  test("höchstens 20 offene eigene Anfragen, Zusagen und fremde Anfragen zählen nicht", async () => {
    const people = Array.from({ length: 22 }, (_, index) => `00000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`);
    await addAccounts(db, people);
    for (const [index, person] of people.entries()) await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, $3)", [person, idOf(person), `viele_${index}`]);
    for (const person of people.slice(0, 20)) expect(await ask(PERSON_A, person)).toBe("asked");
    expect(await ask(PERSON_A, people[20]!)).toBe("full");
    expect(await ask(PERSON_A, people[0]!)).toBe("asked"); // schon gefragt
    expect(await ask(PERSON_B, PERSON_A)).toBe("asked");
    expect(await ask(PERSON_A, PERSON_B)).toBe("friends"); // Eine Zusage geht immer.
    expect(await ask(PERSON_A, people[20]!)).toBe("full");
    await answer(people[0]!, PERSON_A, true);
    expect(await ask(PERSON_A, people[20]!)).toBe("asked");
    expect(await ask(PERSON_A, people[21]!)).toBe("full");
  });

  /** Läuft genau zwischen Prüfen und Eintragen einer Anfrage, wie eine zweite Verbindung im ungünstigsten Moment. */
  const meanwhile = async (sql: string, attempt: () => Promise<void>) => {
    await db.exec(`create function public.meanwhile() returns trigger language plpgsql security definer as $$ begin ${sql}; return new; end $$;
      create trigger meanwhile before insert on public.friendships for each row execute function public.meanwhile();`);
    try {
      await attempt();
    } finally {
      await db.exec("drop function public.meanwhile() cascade");
    }
  };

  test("löscht die andere Person im selben Moment ihre Daten, bleibt die Kennung ihres Kontos geheim", async () => {
    await meanwhile(`delete from public.profiles where person_id = '${PERSON_B}'`, async () => {
      expect(await ask(PERSON_A, PERSON_B)).toBe("gone");
    });
    expect(await everything("friendships")).toEqual([]);
  });

  test("auch mit einer im selben Moment zurückgezogenen Anfrage bleibt es bei 20", async () => {
    const people = Array.from({ length: 20 }, (_, index) => `00000000-0000-4000-8000-0000000003${String(index).padStart(2, "0")}`);
    await addAccounts(db, people);
    for (const [index, person] of people.entries()) await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, $3)", [person, idOf(person), `viele_${index}`]);
    for (const person of people) await ask(PERSON_A, person);
    await ask(PERSON_B, PERSON_A);
    await meanwhile(`delete from public.friendships where person_a = '${PERSON_A}' and person_b = '${PERSON_B}'`, async () => {
      expect(await ask(PERSON_A, PERSON_B)).toBe("full");
    });
    expect(await everything("friendships")).toHaveLength(20);
  });

  test("ohne Benutzernamen kann man nicht fragen", async () => {
    await db.query("delete from public.profiles where person_id = $1", [PERSON_A]);
    expect(await ask(PERSON_A, PERSON_B)).toBe("no_name");
    expect(await everything("friendships")).toEqual([]);
  });

  test("die Suche zeigt höchstens fünf Namen, die so beginnen, ein genauer Treffer steht oben", async () => {
    for (const [index, name] of ["zoe_9", "zoe", "zoe1", "zoex", "zoe_a", "azoe", "zoey"].entries()) {
      const person = `00000000-0000-4000-8000-00000000020${index}`;
      await addAccounts(db, [person]);
      await db.query("insert into public.profiles (person_id, username) values ($1, $2)", [person, name]);
    }
    const search = async (text: string) => ((await call(PERSON_A, "public.search_people($1)", [text])) as Row[]).map(({ username }) => username);
    expect(await search("zoe")).toEqual(["zoe", "zoe1", "zoe_9", "zoe_a", "zoex"]);
    expect(await search("zoe_")).toEqual(["zoe_9", "zoe_a"]); // Der Unterstrich steht für sich selbst, nicht für ein beliebiges Zeichen.
    expect(await search("zoe".padEnd(21, "x"))).toEqual([]);
  });

  test("Herunterladen nennt Freunde und Anfragen, Löschen beendet sie auf beiden Seiten", async () => {
    await db.query(...insertSql("profiles", CLOSED.profiles!.row(PERSON_C)));
    await ask(PERSON_A, PERSON_B);
    await answer(PERSON_B, PERSON_A, true);
    await ask(PERSON_C, PERSON_A);
    await ask(PERSON_C, PERSON_B);
    const { friendships } = (await call(PERSON_A, "public.export_my_data()", [])) as { friendships: Row[] };
    expect(friendships).toEqual([
      { status: "friends", id: idOf(PERSON_B), username: "person_b", since: expect.any(String) },
      { status: "incoming", id: idOf(PERSON_C), username: "person_c", since: expect.any(String) },
    ]);
    await call(PERSON_A, "public.delete_my_data()", []);
    expect(await seen(PERSON_B)).toEqual({ ...nobody, incoming: ["person_c"] });
    expect(await everything("friendships")).toHaveLength(1);
  });
});

describe("Profilbild", () => {
  const ID = "00000000-0000-4000-8000-0000000000ff";
  const set = (picture: string | null, content: string | null) => queryAs(db, "authenticated", signedIn(PERSON_A), "select public.set_picture($1, $2) as saved", [picture, content]);
  const saved = async () => (await db.query("select picture, picture_content from public.profiles where person_id = $1", [PERSON_A])).rows;

  test("entfernen leert Kennung und Inhalt, der Name bleibt", async () => {
    await set(null, null);
    expect(await everything("profiles")).toMatchObject([{ username: "person_a", picture: null, picture_content: null }, { username: "person_b", picture_content: "verschlüsselt von b" }]);
  });

  test("ohne Benutzernamen gibt es kein Bild", async () => {
    await db.query("delete from public.profiles where person_id = $1", [PERSON_A]);
    expect((await set(ID, "neu")).rows).toEqual([{ saved: false }]);
    expect(await saved()).toEqual([]);
  });

  test.each([["zu groß", ID, "x".repeat(140_001)], ["zu groß mit wenigen Zeichen", ID, "😀".repeat(35_001)], ["Bild einer anderen Person", CLOSED.profiles!.row(PERSON_B).picture as string, "x"], ["Inhalt ohne Kennung", null, "x"], ["Kennung ohne Inhalt", ID, null]])("abgelehnt: %s", async (_, picture, content) => {
    const before = await saved();
    // Die eigene Meldung der Datenbank enthielte die ganze Zeile, mit Name und Kennung des Kontos.
    const error = await set(picture, content).catch((reason) => reason);
    expect(error.message).toBe("Bild abgelehnt");
    expect(String(error.detail ?? "")).toBe("");
    expect(await saved()).toEqual(before);
  });
});

describe("Benutzername", () => {
  const as = (person: string, name: string | null) => queryAs(db, "authenticated", signedIn(person), "select public.set_username($1)", [name]);
  const names = async () => (await db.query("select person_id, username from public.profiles order by person_id")).rows;

  test("wählen legt das Profil an, ändern behält die Kennung", async () => {
    await db.exec("truncate profiles, friendships, groups, group_members, challenges, challenge_people, shared_items");
    await as(PERSON_A, "lea_1");
    const [first] = (await everything("profiles")) as Row[];
    expect(first).toMatchObject({ person_id: PERSON_A, username: "lea_1" });
    expect(first!.id).not.toBe(PERSON_A);
    await as(PERSON_A, "lea_2");
    expect(await everything("profiles")).toEqual([{ ...first, username: "lea_2" }]);
  });

  test("ein frei gewordener Name ist wieder zu haben", async () => {
    await as(PERSON_B, "umbenannt");
    await as(PERSON_A, "person_b");
    expect(await names()).toEqual([{ person_id: PERSON_A, username: "person_b" }, { person_id: PERSON_B, username: "umbenannt" }]);
  });

  test.each([
    ["zu kurz", "ab"], ["zu lang", "x".repeat(21)], ["leer", ""], ["Großbuchstaben", "Lea"], ["Umlaut", "jörg"], ["Leerzeichen", "lea m"], ["Leerzeichen am Ende", "lea "],
    ["Zeilenumbruch am Ende", "lea\n"], ["Bindestrich", "lea-m"], ["ähnlicher Buchstabe aus einer anderen Schrift", "lе\u0430123"], ["E-Mail", "lea@example.test"], ["HTML", "<b>lea</b>"],
  ])("abgelehnt: %s", async (_, wrong) => {
    const before = await names();
    await expect(as(PERSON_A, wrong)).rejects.toMatchObject({ code: "23514", message: "Name abgelehnt", detail: undefined });
    expect(await names()).toEqual(before);
  });

  test.each(["abc", "x".repeat(20), "___", "123"])("erlaubt: %s", async (name) => {
    await as(PERSON_A, name);
    expect(await names()).toContainEqual({ person_id: PERSON_A, username: name });
  });
});

test("wer die angemeldete Person ist, darf nur ein angemeldetes Konto abfragen", async () => {
  const { rows } = await db.query(`
    select proconfig as config, has_function_privilege('authenticated', oid, 'execute') as authenticated,
      has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('service_role', oid, 'execute') as server
    from pg_proc where oid = 'public.current_person()'::regprocedure`);
  expect(rows).toEqual([{ config: ['search_path=""'], authenticated: true, anon: false, server: false }]);
});

test("jede Abfrage bestimmt die Person nur einmal, nie je Zeile", async () => {
  // current_person() liest bei jedem Aufruf die Konten. In Abfragen steht deshalb immer (select public.current_person()), allein nur nach „:=“.
  const { rows: functions } = await db.query("select proname from pg_proc where pronamespace = 'public'::regnamespace and regexp_replace(prosrc, '(\\(select |:= )public\\.current_person\\(\\)', '', 'g') ~ 'current_person\\('");
  expect(functions).toEqual([]);
  const { rows: rules } = await db.query("select tablename, policyname from pg_policies where schemaname = 'public' and regexp_replace(concat(qual, ' ', with_check), 'SELECT (public\\.)?current_person\\(\\)', '', 'g') ~ 'current_person\\('");
  expect(rules).toEqual([]);
});

describe.each(["ingest_keys", "read_keys"])("eigene Schlüssel: %s", (table) => {
  const NEW_HASH = "c".repeat(64);
  const revoke = `update public.${table} set revoked_at = now() where revoked_at is null`;
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);

  test("anlegen: die Person kommt aus der Anmeldung", async () => {
    await as(PERSON_A, `insert into public.${table} (key_hash) values ($1)`, [NEW_HASH]);
    const { rows } = await db.query(`select person_id, revoked_at, created_at > now() - interval '1 minute' as fresh from public.${table} where key_hash = $1`, [NEW_HASH]);
    expect(rows).toEqual([{ person_id: PERSON_A, revoked_at: null, fresh: true }]);
  });

  test("anlegen geht nicht ohne Person, ohne Anmeldung und nicht mit etwas anderem als einer Prüfsumme", async () => {
    const insert = `insert into public.${table} (key_hash) values ($1)`;
    const before = await everything(table);
    await expect(queryAs(db, "authenticated", { role: "authenticated" }, insert, [NEW_HASH])).rejects.toThrow("row-level security");
    await expect(queryAs(db, "anon", null, insert, [NEW_HASH])).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, insert, [`ht_${"a".repeat(43)}`])).rejects.toThrow("violates check constraint");
    expect(await everything(table)).toEqual(before);
  });

  test("sperren trifft nur eigene Schlüssel, auch ohne Einschränkung im Befehl", async () => {
    await as(PERSON_A, revoke);
    const { rows } = await db.query(`select person_id, revoked_at is not null as revoked from public.${table} order by person_id`);
    expect(rows).toEqual([{ person_id: PERSON_A, revoked: true }, { person_id: PERSON_B, revoked: false }]);
  });

  test("gesperrt bleibt gesperrt, und der Zeitpunkt lässt sich nicht mehr ändern", async () => {
    await as(PERSON_A, revoke);
    const before = await everything(table);
    await as(PERSON_A, `update public.${table} set revoked_at = null`);
    await as(PERSON_A, `update public.${table} set revoked_at = now() + interval '1 day'`);
    expect(await everything(table)).toEqual(before);
    await expect(as(PERSON_B, `update public.${table} set revoked_at = null`)).rejects.toThrow("row-level security");
  });
});

test("der gesperrte Schlüssel gilt für den Empfang sofort nicht mehr", async () => {
  const hash = PERSON_A.slice(-1).repeat(64);
  const personOf = async () => (await queryAs(db, "service_role", null, "select public.ingest_person($1) as person", [hash])).rows;
  expect(await personOf()).toEqual([{ person: PERSON_A }]);
  await queryAs(db, "authenticated", signedIn(PERSON_A), "update public.ingest_keys set revoked_at = now() where revoked_at is null");
  expect(await personOf()).toEqual([{ person: null }]);
});

describe("eigene Einträge im Tagebuch", () => {
  const NEW_ID = "00000000-0000-4000-8000-0000000000ff";
  const insert = "insert into public.entries (id, occurred_at, time_zone, mood) values ($1, '2026-01-16T07:00:00Z', 'Europe/Berlin', 3)";
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);

  test("der Name des Getränks steht beim Herunterladen dabei, fremde Namen nicht, und beim Löschen geht er mit", async () => {
    await as(PERSON_A, "insert into public.entries (id, occurred_at, time_zone, caffeine_mg, drink) values ($1, '2026-01-16T07:00:00Z', 'Europe/Berlin', 80, 'Espresso')", [NEW_ID]);
    await db.query("update public.entries set caffeine_mg = 90, drink = 'Kaffee' where person_id = $1", [PERSON_B]);
    const drinks = async () => ((await as(PERSON_A, "select public.export_my_data() as data")).rows[0] as { data: { entries: Row[] } }).data.entries.map(({ drink }) => drink);
    expect(await drinks()).toEqual([null, "Espresso"]);
    await as(PERSON_A, "update public.entries set drink = 'Tee' where caffeine_mg is not null");
    expect(await drinks()).toEqual([null, "Tee"]);
    await as(PERSON_A, "select public.delete_my_data()");
    expect((await db.query("select drink from public.entries")).rows).toEqual([{ drink: "Kaffee" }]);
  });

  test("anlegen: die Person kommt aus der Anmeldung, bei Einträgen und Feldern", async () => {
    await as(PERSON_A, insert, [NEW_ID]);
    await as(PERSON_A, "insert into public.entry_fields (id, name, type) values ($1, 'Sauna', 'boolean')", [NEW_ID]);
    for (const table of ["entries", "entry_fields"]) {
      expect((await db.query(`select person_id from public.${table} where id = $1`, [NEW_ID])).rows).toEqual([{ person_id: PERSON_A }]);
    }
  });

  test("anlegen geht nicht ohne Person und nicht ohne Anmeldung", async () => {
    await expect(queryAs(db, "authenticated", { role: "authenticated" }, insert, [NEW_ID])).rejects.toThrow("row-level security");
    await expect(queryAs(db, "anon", null, insert, [NEW_ID])).rejects.toThrow("permission denied");
  });

  test("ändern und entfernen trifft nur eigene Zeilen, auch ohne Einschränkung im Befehl", async () => {
    await as(PERSON_A, "update public.entries set mood = 1");
    await as(PERSON_A, "update public.entry_fields set archived_at = now()");
    expect((await db.query("select person_id, mood from public.entries order by person_id")).rows).toEqual([{ person_id: PERSON_A, mood: 1 }, { person_id: PERSON_B, mood: 4 }]);
    expect((await db.query("select archived_at is not null as archived from public.entry_fields order by person_id")).rows).toEqual([{ archived: true }, { archived: false }]);
  });

  test("die Kennung eines fremden Eintrags überschreibt ihn nicht", async () => {
    const before = await everything("entries");
    await expect(as(PERSON_A, insert, [PERSON_B])).rejects.toThrow("duplicate key");
    expect((await as(PERSON_A, "update public.entries set mood = 1 where id = $1 returning id", [PERSON_B])).rows).toEqual([]);
    expect(await everything("entries")).toEqual(before);
  });

  test.each([
    ["Stimmung 0", { mood: 0 }], ["Stimmung 6", { mood: 6 }], ["Energie 6", { energy: 6 }], ["Stress 0", { stress: 0 }],
    ["Koffein unter 0", { caffeine_mg: -1 }], ["zu viel Koffein", { caffeine_mg: 2001 }], ["Getränk ohne Namen", { drink: "" }], ["zu langer Name des Getränks", { drink: "x".repeat(41) }], ["Alkohol unter 0", { alcohol_drinks: -1 }], ["zu viel Alkohol", { alcohol_drinks: 51 }],
    ["keine Minute geatmet", { breathing_minutes: 0 }], ["zu lange geatmet", { breathing_minutes: 241 }], ["keine Minute meditiert", { meditation_minutes: 0 }], ["zu lange meditiert", { meditation_minutes: 241 }],
    ["leere Notiz", { note: "" }], ["zu lange Notiz", { note: "x".repeat(2001) }], ["eigene Felder als Liste", { custom: "[1]" }], ["zu viele eigene Felder", { custom: JSON.stringify({ x: "x".repeat(5000) }) }],
    ["ohne jeden Wert", { mood: null, note: null }], ["nur der Name eines Getränks", { mood: null, note: null, drink: "Kaffee" }], ["vor dem Jahr 2000", { occurred_at: "1999-12-31T00:00:00Z" }],
  ])("Eintrag wird abgelehnt: %s", async (_, wrong) => {
    await expect(db.query(...insertSql("entries", { ...TABLES.entries!.row(PERSON_A), id: NEW_ID, ...wrong }))).rejects.toThrow("violates check constraint");
  });

  test.each(["breathing_minutes", "meditation_minutes"])("ein Eintrag darf nur aus Minuten bestehen: %s", async (column) => {
    await as(PERSON_A, `insert into public.entries (id, occurred_at, time_zone, ${column}) values ($1, '2026-01-16T07:00:00Z', 'Europe/Berlin', 5)`, [NEW_ID]);
    expect((await db.query(`select person_id, ${column} as minutes from public.entries where id = $1`, [NEW_ID])).rows).toEqual([{ person_id: PERSON_A, minutes: 5 }]);
  });
});

describe("eigene Uhr", () => {
  const as = (person: string, sql: string) => queryAs(db, "authenticated", signedIn(person), sql);

  test("anlegen: die Person kommt aus der Anmeldung, und es bleibt bei einer Zeile", async () => {
    await db.exec("truncate settings");
    await as(PERSON_A, "insert into public.settings (watch) values ('apple')");
    expect(await everything("settings")).toEqual([{ person_id: PERSON_A, watch: "apple", home: null }]);
    await expect(as(PERSON_A, "insert into public.settings (watch) values ('garmin')")).rejects.toThrow("duplicate key");
  });

  test("anlegen geht nicht ohne Person", async () => {
    await expect(queryAs(db, "authenticated", { role: "authenticated" }, "insert into public.settings (watch) values ('apple')")).rejects.toThrow("row-level security");
  });

  test("ändern trifft nur die eigene Zeile, und nur bekannte Uhren gelten", async () => {
    await as(PERSON_A, "update public.settings set watch = 'apple'");
    const changed = await everything("settings");
    expect(changed).toMatchObject([{ person_id: PERSON_A, watch: "apple" }, { person_id: PERSON_B, watch: "garmin" }]);
    await expect(as(PERSON_A, "update public.settings set watch = 'sonnenuhr'")).rejects.toThrow("violates check constraint");
    expect(await everything("settings")).toEqual(changed);
  });
});

describe("eigene Erinnerung und Geräte", () => {
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);

  test("anlegen: die Person kommt aus der Anmeldung, und es bleibt bei einer Erinnerung", async () => {
    await db.exec("truncate reminders, push_devices");
    await as(PERSON_A, "insert into public.reminders (remind_at, time_zone) values ('21:15', 'Europe/Berlin')");
    await as(PERSON_A, "insert into public.push_devices (endpoint) values ('https://web.push.apple.com/neu')");
    expect(await everything("reminders")).toEqual([{ person_id: PERSON_A, remind_at: "21:15:00", time_zone: "Europe/Berlin", last_day: null }]);
    expect(await everything("push_devices")).toMatchObject([{ person_id: PERSON_A, endpoint: "https://web.push.apple.com/neu" }]);
    await expect(as(PERSON_A, "insert into public.reminders (remind_at, time_zone) values ('20:00', 'Europe/Berlin')")).rejects.toThrow("duplicate key");
  });

  test("anlegen geht nicht ohne Person", async () => {
    const nobody = (sql: string) => queryAs(db, "authenticated", { role: "authenticated" }, sql);
    await expect(nobody("insert into public.reminders (remind_at, time_zone) values ('20:00', 'Europe/Berlin')")).rejects.toThrow(/row-level security|null value/);
    await expect(nobody("insert into public.push_devices (endpoint) values ('https://web.push.apple.com/neu')")).rejects.toThrow(/row-level security|null value/);
  });

  test("ändern trifft nur die eigene Erinnerung", async () => {
    await as(PERSON_A, "update public.reminders set remind_at = '07:30', time_zone = 'America/New_York'");
    expect(await everything("reminders")).toMatchObject([
      { person_id: PERSON_A, remind_at: "07:30:00", time_zone: "America/New_York" },
      { person_id: PERSON_B, remind_at: "20:00:00", time_zone: "Europe/Berlin" },
    ]);
  });

  test("ein Gerät gehört nie zu zwei Konten", async () => {
    const before = await everything("push_devices");
    await expect(as(PERSON_A, "insert into public.push_devices (endpoint) values ($1)", [`https://web.push.apple.com/${PERSON_B}`])).rejects.toThrow("duplicate key");
    expect(await everything("push_devices")).toEqual(before);
  });
});

describe("Gewicht und Fotos", () => {
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);

  test("anlegen: die Person kommt aus der Anmeldung", async () => {
    await db.exec("truncate weight_profile, weight_entries, weight_photos");
    await as(PERSON_A, "insert into public.weight_profile (height, age, goal) values (180, 30, 75)");
    await as(PERSON_A, "insert into public.weight_entries (day, weight) values ('2026-01-16', 80)");
    await as(PERSON_A, "insert into public.weight_photos (id, content) values ($1, 'x')", [PERSON_A]);
    for (const table of ["weight_profile", "weight_entries", "weight_photos"]) {
      expect((await db.query(`select person_id from public.${table}`)).rows).toEqual([{ person_id: PERSON_A }]);
    }
  });

  test("beide können am selben Tag messen, ändern trifft nur eigene Zeilen", async () => {
    await as(PERSON_A, "update public.weight_entries set weight = 70");
    await as(PERSON_A, "update public.weight_profile set height = 170");
    expect((await db.query("select weight from public.weight_entries order by person_id")).rows).toEqual([{ weight: 70 }, { weight: 80.4 }]);
    expect((await db.query("select height from public.weight_profile order by person_id")).rows).toEqual([{ height: 170 }, { height: 180 }]);
  });

  test("die Kennung eines fremden Fotos überschreibt es nicht", async () => {
    const before = await everything("weight_photos");
    await expect(as(PERSON_A, "insert into public.weight_photos (id, content) values ($1, 'x')", [PERSON_B])).rejects.toThrow("duplicate key");
    expect(await everything("weight_photos")).toEqual(before);
  });
});

describe("Trainings", () => {
  const NEW_ID = "00000000-0000-4000-8000-0000000000fc";
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
  const row = (change: Row = {}): Row => ({ ...TABLES.workouts!.row(PERSON_A), id: NEW_ID, ...change });
  const add = (change: Row = {}) => {
    const own = row(change);
    delete own.person_id;
    return as(PERSON_A, ...insertSql("workouts", own));
  };

  test("anlegen und löschen geht nur bei eigenen Zeilen, ändern gar nicht", async () => {
    await add();
    expect((await db.query("select person_id from public.workouts where id = $1", [NEW_ID])).rows).toEqual([{ person_id: PERSON_A }]);
    await expect(as(PERSON_A, "update public.workouts set seconds = 1")).rejects.toThrow("permission denied");
    await as(PERSON_A, "delete from public.workouts");
    expect((await db.query("select person_id from public.workouts")).rows).toEqual([{ person_id: PERSON_B }]);
  });

  test("die Person lässt sich nicht mitschicken, dieselbe Kennung legt nichts doppelt an", async () => {
    const before = await everything("workouts");
    await expect(as(PERSON_A, ...insertSql("workouts", row({ person_id: PERSON_B })))).rejects.toThrow("permission denied");
    await expect(add({ id: PERSON_A })).rejects.toThrow("duplicate key");
    await expect(add({ id: PERSON_B })).rejects.toThrow("duplicate key");
    expect(await everything("workouts")).toEqual(before);
  });

  test("Grenzen: Erlaubtes geht, alles daneben nicht", async () => {
    const sets = (count: number) => JSON.stringify(Array.from({ length: count }, (_, index) => ({ exercise: "x", set: index + 1, reps: 1 })));
    for (const change of [{ seconds: 1 }, { seconds: 43200 }, { kcal: null }, { kcal: 0 }, { kcal: 5000 }, { goal: "lose" }, { name: "x".repeat(60) }, { sets: sets(100) }]) {
      await add(change);
      await as(PERSON_A, "delete from public.workouts where id = $1", [NEW_ID]);
    }
    for (const change of [
      { seconds: 0 }, { seconds: 43201 }, { kcal: -1 }, { kcal: 5001 }, { goal: "x" }, { name: "" }, { name: "x".repeat(61) }, { program: "Gym 1" }, { time_zone: "Mond/Krater" },
      { started_at: "1999-12-31T00:00:00Z" }, { sets: "[]" }, { sets: "{}" }, { sets: "null" }, { sets: sets(101) }, { sets: JSON.stringify([{ exercise: "x".repeat(20001) }]) },
    ]) await expect(add(change), JSON.stringify(change).slice(0, 60)).rejects.toThrow();
  });
});

describe("Strecke eines Laufs", () => {
  const RUN_ID = "00000000-0000-4000-8000-0000000000fd";
  const as = (sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(PERSON_A), sql, params);
  const add = (change: Row) => {
    const own: Row = { ...TABLES.workouts!.row(PERSON_A), id: RUN_ID, name: "Lauf", program: "lauf", ...change };
    delete own.person_id;
    return as(...insertSql("workouts", own));
  };

  test("ist freiwillig und nur bei Läufen in festen Grenzen möglich", async () => {
    for (const distance_m of [null, 100, 6200, 100_000]) {
      await add({ distance_m });
      expect((await db.query("select distance_m from public.workouts where id = $1", [RUN_ID])).rows).toEqual([{ distance_m }]);
      await as("delete from public.workouts where id = $1", [RUN_ID]);
    }
    for (const change of [{ distance_m: 99 }, { distance_m: 0 }, { distance_m: -5000 }, { distance_m: 100_001 }, { distance_m: 5000, program: "gym" }]) await expect(add(change), JSON.stringify(change)).rejects.toThrow("workouts_distance");
  });

  test("lässt sich danach nicht ändern, wird mit heruntergeladen und mit gelöscht", async () => {
    await add({ distance_m: 6200 });
    await expect(as("update public.workouts set distance_m = 5000")).rejects.toThrow("permission denied");
    const [{ data }] = (await as("select public.export_my_data() as data")).rows as [{ data: Record<string, Row[]> }];
    expect(data.workouts!.map(({ id, distance_m }) => [id, distance_m])).toContainEqual([RUN_ID, 6200]);
    await as("select public.delete_my_data()");
    expect((await db.query("select person_id from public.workouts")).rows).toEqual([{ person_id: PERSON_B }]);
  });
});

describe("Trainingspläne und Trainingsziele", () => {
  const NEW_ID = "00000000-0000-4000-8000-0000000000fb";
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
  const plan = (change: Row = {}): Row => ({ ...TABLES.training_plans!.row(PERSON_A), id: NEW_ID, ...change });

  test("anlegen, ändern und löschen geht nur bei eigenen Zeilen", async () => {
    await as(PERSON_A, "insert into public.training_plans (id, name, days) values ($1, 'Neu', $2)", [NEW_ID, plan().days]);
    expect((await db.query("select person_id from public.training_plans where id = $1", [NEW_ID])).rows).toEqual([{ person_id: PERSON_A }]);
    await as(PERSON_A, "update public.training_plans set name = 'Anders'");
    await as(PERSON_A, "update public.training_goals set goal = 'lose', steps = 9000, runs = null, run_minutes = null");
    expect((await db.query("select name from public.training_plans where person_id = $1", [PERSON_B])).rows).toEqual([{ name: "Mein Plan" }]);
    expect((await db.query("select goal, steps from public.training_goals where person_id = $1", [PERSON_B])).rows).toEqual([{ goal: "keep", steps: 8000 }]);
    await as(PERSON_A, "delete from public.training_plans");
    await as(PERSON_A, "delete from public.training_goals");
    expect((await db.query("select person_id from public.training_plans")).rows).toEqual([{ person_id: PERSON_B }]);
    expect((await db.query("select person_id from public.training_goals")).rows).toEqual([{ person_id: PERSON_B }]);
  });

  test("die Person lässt sich nicht mitschicken, eine fremde Kennung überschreibt nichts", async () => {
    const before = await everything("training_plans");
    await expect(as(PERSON_A, ...insertSql("training_plans", plan({ person_id: PERSON_B })))).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "update public.training_goals set person_id = $1", [PERSON_B])).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "insert into public.training_plans (id, name, days) values ($1, 'x', $2)", [PERSON_B, plan().days])).rejects.toThrow("duplicate key");
    expect(await everything("training_plans")).toEqual(before);
  });

  test("Grenzen: Falsches nimmt die Datenbank nicht an", async () => {
    for (const change of [{ name: "" }, { name: "x".repeat(41) }, { days: "[]" }, { days: "{}" }, { days: "null" }, { days: JSON.stringify(Array.from({ length: 8 }, () => ({}))) }, { days: JSON.stringify([{ name: "x".repeat(40_001) }]) }])
      await expect(db.query(...insertSql("training_plans", plan(change))), JSON.stringify(change).slice(0, 60)).rejects.toThrow();
    for (const wrong of ["goal = 'x'", "steps = 0", "steps = 100001", "runs = 8", "runs = -1", "run_minutes = 0"])
      await expect(db.query(`update public.training_goals set ${wrong}`), wrong).rejects.toThrow();
  });
});

describe("Eigene Übungen und Startseite", () => {
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
  const NEW_KEY = OWN_EXERCISE.replace("aa-", "ab-");

  test("anlegen, umbenennen, ausblenden und löschen geht nur bei eigenen Zeilen", async () => {
    await as(PERSON_A, "insert into public.training_exercises (key, name) values ($1, 'Neu')", [NEW_KEY]);
    expect((await db.query("select person_id, hidden from public.training_exercises where key = $1", [NEW_KEY])).rows).toEqual([{ person_id: PERSON_A, hidden: false }]);
    await as(PERSON_A, "update public.training_exercises set name = 'Anders', hidden = true");
    expect((await db.query("select name, hidden from public.training_exercises where person_id = $1", [PERSON_B])).rows).toEqual([{ name: "Belt Squat", hidden: false }]);
    await as(PERSON_A, "delete from public.training_exercises");
    expect((await db.query("select person_id from public.training_exercises")).rows).toEqual([{ person_id: PERSON_B }]);
  });

  test("Person und Schlüssel lassen sich weder mitschicken noch ändern", async () => {
    const before = await everything("training_exercises");
    await expect(as(PERSON_A, ...insertSql("training_exercises", { person_id: PERSON_B, key: NEW_KEY, name: "x" }))).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "update public.training_exercises set person_id = $1", [PERSON_B])).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "update public.training_exercises set key = $1", [NEW_KEY])).rejects.toThrow("permission denied");
    expect(await everything("training_exercises")).toEqual(before);
  });

  test("Grenzen: Falsches nimmt die Datenbank nicht an", async () => {
    for (const change of [{ name: "" }, { name: "x".repeat(41) }, { key: "bankdruecken" }, { key: OWN_EXERCISE.replace("-lm-", "--") }, { key: `${OWN_EXERCISE}x` }, { key: `${OWN_EXERCISE}\n` }])
      await expect(db.query(...insertSql("training_exercises", { person_id: PERSON_A, key: NEW_KEY, name: "x", ...change })), JSON.stringify(change)).rejects.toThrow();
  });

  test("die Startseite steht in derselben Zeile wie die Uhr und braucht keine", async () => {
    await db.exec("truncate settings");
    await as(PERSON_A, "insert into public.settings (home) values ($1)", ['["training","food"]']);
    expect(await everything("settings")).toEqual([{ person_id: PERSON_A, watch: null, home: ["training", "food"] }]);
    await as(PERSON_B, "update public.settings set home = '[]'");
    await as(PERSON_A, "update public.settings set watch = 'apple'");
    expect(await everything("settings")).toEqual([{ person_id: PERSON_A, watch: "apple", home: ["training", "food"] }]);
    await as(PERSON_A, "update public.settings set home = null");
    for (const wrong of ["{}", "null", '"training"', JSON.stringify(Array(21).fill("x")), JSON.stringify(["x".repeat(500)])])
      await expect(as(PERSON_A, "update public.settings set home = $1", [wrong]), wrong.slice(0, 40)).rejects.toThrow("violates check constraint");
  });
});

describe("Tagesprotokoll und Ziele", () => {
  const NEW_ID = "00000000-0000-4000-8000-0000000000fd";
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
  const wrong = (change: Row) => db.query(...insertSql("food_log", { ...TABLES.food_log!.row(PERSON_A), id: NEW_ID, ...change }));

  test("eintragen, ändern und löschen geht nur bei eigenen Zeilen", async () => {
    await as(PERSON_A, "insert into public.food_log (id, occurred_at, time_zone, name, amount) values ($1, now(), 'Europe/Berlin', 'Apfel', 150)", [NEW_ID]);
    expect((await db.query("select person_id, unit, water, kcal from public.food_log where id = $1", [NEW_ID])).rows).toEqual([{ person_id: PERSON_A, unit: "g", water: false, kcal: null }]);
    await as(PERSON_A, "update public.food_log set amount = 75.5");
    await as(PERSON_A, "update public.nutrition_goals set kcal = null, protein = 90");
    expect((await db.query("select amount::float from public.food_log where person_id = $1", [PERSON_B])).rows).toEqual([{ amount: 60 }]);
    expect((await db.query("select * from public.nutrition_goals where person_id = $1", [PERSON_B])).rows).toMatchObject([{ kcal: 2100, protein: null }]);
    await as(PERSON_A, "delete from public.food_log");
    await as(PERSON_A, "delete from public.nutrition_goals");
    expect((await db.query("select person_id from public.food_log")).rows).toEqual([{ person_id: PERSON_B }]);
    expect((await db.query("select person_id from public.nutrition_goals")).rows).toEqual([{ person_id: PERSON_B }]);
  });

  test("die Person lässt sich nicht mitschicken, eine fremde Kennung überschreibt nichts", async () => {
    const before = await everything("food_log");
    await expect(as(PERSON_A, "insert into public.food_log (id, person_id, occurred_at, time_zone, name, amount) values ($1, $2, now(), 'Europe/Berlin', 'x', 1)", [NEW_ID, PERSON_B])).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "insert into public.nutrition_goals (person_id, kcal) values ($1, 1)", [PERSON_B])).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "insert into public.food_log (id, occurred_at, time_zone, name, amount) values ($1, now(), 'Europe/Berlin', 'x', 1)", [PERSON_B])).rejects.toThrow("duplicate key");
    expect(await everything("food_log")).toEqual(before);
  });

  test.each([
    ["Menge 0", { amount: 0 }], ["Menge über 5000", { amount: 5000.1 }], ["Zeitzone unbekannt", { time_zone: "Mars/Olympus" }],
    ["Wasser mit kcal", { water: true, unit: "ml" }], ["Wasser in g", { water: true, kcal: null }], ["Zucker über Kohlenhydraten", { carbohydrates: 1, sugars: 2 }],
  ])("unmöglich: %s", async (_name, change) => {
    await expect(wrong(change)).rejects.toThrow();
  });

  test("die Mahlzeit ist einer von vier Werten oder leer, bei Wasser immer leer, und lässt sich nur beim Eintragen mitschicken", async () => {
    for (const meal of ["breakfast", "lunch", "dinner", "snack", null]) {
      await as(PERSON_A, "insert into public.food_log (id, occurred_at, time_zone, name, amount, meal) values ($1, now(), 'Europe/Berlin', 'Apfel', 150, $2)", [NEW_ID, meal]);
      expect((await db.query("select meal from public.food_log where id = $1", [NEW_ID])).rows).toEqual([{ meal }]);
      await db.query("delete from public.food_log where id = $1", [NEW_ID]);
    }
    for (const meal of ["", "brunch", "Lunch"]) await expect(wrong({ meal })).rejects.toThrow("violates check constraint");
    await expect(wrong({ water: true, unit: "ml", kcal: null, meal: "snack" })).rejects.toThrow("violates check constraint");
    await expect(as(PERSON_A, "update public.food_log set meal = 'snack'")).rejects.toThrow("permission denied");
  });

  test("Wasser ohne Nährwerte ist erlaubt", async () => {
    await wrong({ water: true, unit: "ml", kcal: null, name: "Wasser", amount: 250 });
  });
});

describe("Rezepte und Einkaufsliste", () => {
  const RECIPE = "00000000-0000-4000-8000-0000000000dd";
  const FOOD = "00000000-0000-4000-8000-0000000000de";
  const [ONE, TWO, THREE] = ["00000000-0000-4000-8000-0000000000c1", "00000000-0000-4000-8000-0000000000c2", "00000000-0000-4000-8000-0000000000c3"];
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
  const save = (person: string, id: string, items: unknown, name = "Porridge", portions = 2) =>
    as(person, "select public.save_recipe($1, $2, $3, $4)", [id, name, portions, items]);
  const items = async (id: string) => (await db.query("select position, name, amount::float, unit, kcal::float, person_id from public.recipe_items where recipe_id = $1 order by position", [id])).rows;
  const wrong = (table: string, change: Row) => db.query(...insertSql(table, { ...TABLES[table]!.row(PERSON_A), ...(table === "recipe_items" ? {} : { id: RECIPE }), ...change }));

  beforeEach(async () => {
    await db.query("insert into public.foods (id, person_id, name, unit, kcal) values ($1, $2, 'Hafermilch', 'ml', 46.5)", [FOOD, PERSON_A]);
  });

  test("speichern: Name, Einheit und Nährwerte kommen aus dem eigenen Produkt, die Person aus der Anmeldung", async () => {
    expect((await save(PERSON_A, RECIPE, [{ id: ONE, food: FOOD, amount: 250 }, { id: TWO, food: PERSON_A, amount: 80.5 }])).rows).toEqual([{ save_recipe: "ok" }]);
    expect(await items(RECIPE)).toEqual([
      { position: 0, name: "Hafermilch", amount: 250, unit: "ml", kcal: 46.5, person_id: PERSON_A },
      { position: 1, name: "Hafermüsli", amount: 80.5, unit: "g", kcal: 372.5, person_id: PERSON_A },
    ]);
    expect((await db.query("select name, portions, person_id from public.recipes where id = $1", [RECIPE])).rows).toEqual([{ name: "Porridge", portions: 2, person_id: PERSON_A }]);
  });

  test("ändern: behaltene Zutaten bleiben Kopien, auch wenn sich das Produkt ändert oder fehlt", async () => {
    await save(PERSON_A, RECIPE, [{ id: ONE, food: FOOD, amount: 250 }, { id: TWO, food: PERSON_A, amount: 80 }]);
    await db.query("update public.foods set name = 'Sojamilch', kcal = 33 where id = $1", [FOOD]);
    await db.query("delete from public.foods where id = $1", [PERSON_A]);
    await save(PERSON_A, RECIPE, [{ id: TWO, amount: 60 }, { id: ONE, amount: 300 }, { id: THREE, food: FOOD, amount: 100 }], "Porridge mit Milch", 3);
    expect(await items(RECIPE)).toEqual([
      { position: 0, name: "Hafermüsli", amount: 60, unit: "g", kcal: 372.5, person_id: PERSON_A },
      { position: 1, name: "Hafermilch", amount: 300, unit: "ml", kcal: 46.5, person_id: PERSON_A },
      { position: 2, name: "Sojamilch", amount: 100, unit: "ml", kcal: 33, person_id: PERSON_A },
    ]);
    expect((await db.query("select name, portions from public.recipes where id = $1", [RECIPE])).rows).toEqual([{ name: "Porridge mit Milch", portions: 3 }]);
  });

  describe("mit Mahlzeit, Dauer und „Vegetarisch“", () => {
    const details = async () => (await db.query("select name, meal, minutes, vegetarian from public.recipes where id = $1", [RECIPE])).rows;
    // Wie die App über PostgREST: Die Argumente haben Namen, daran erkennt die Datenbank die Fassung.
    const saveAll = (person: string, meal: unknown, minutes: unknown, vegetarian: unknown, list: unknown = [{ id: ONE, food: FOOD, amount: 250 }], id = RECIPE) =>
      as(person, "select public.save_recipe(p_id => $1, p_name => 'Curry', p_portions => 2, p_items => $2, p_meal => $3, p_minutes => $4, p_vegetarian => $5)", [id, list, meal, minutes, vegetarian]);

    test("speichern, ändern und wieder leeren", async () => {
      expect((await saveAll(PERSON_A, "dinner", 25, true)).rows).toEqual([{ save_recipe: "ok" }]);
      expect(await details()).toEqual([{ name: "Curry", meal: "dinner", minutes: 25, vegetarian: true }]);
      expect(await items(RECIPE)).toMatchObject([{ name: "Hafermilch", amount: 250, person_id: PERSON_A }]);
      await saveAll(PERSON_A, null, null, null, [{ id: ONE, amount: 100 }]);
      expect(await details()).toEqual([{ name: "Curry", meal: null, minutes: null, vegetarian: null }]);
      expect(await items(RECIPE)).toMatchObject([{ name: "Hafermilch", amount: 100 }]);
    });

    test("die bisherige App speichert weiter mit vier Angaben, die neuen bleiben dabei stehen", async () => {
      await saveAll(PERSON_A, "lunch", 20, true);
      await as(PERSON_A, "select public.save_recipe(p_id => $1, p_name => 'Curry scharf', p_portions => 3, p_items => $2)", [RECIPE, [{ id: ONE, amount: 300 }]]);
      expect(await details()).toEqual([{ name: "Curry scharf", meal: "lunch", minutes: 20, vegetarian: true }]);
      expect(await items(RECIPE)).toMatchObject([{ amount: 300 }]);
      // Ein neues Rezept aus der bisherigen App hat keine Angaben, nichts ist geraten.
      await db.query("delete from public.recipes where id = $1", [RECIPE]);
      await save(PERSON_A, RECIPE, [{ id: ONE, food: FOOD, amount: 1 }]);
      expect(await details()).toEqual([{ name: "Porridge", meal: null, minutes: null, vegetarian: null }]);
    });

    test("passt eine Angabe oder Zutat nicht, ändert sich gar nichts", async () => {
      await saveAll(PERSON_A, "lunch", 20, true);
      const before = [await everything("recipes"), await everything("recipe_items")];
      for (const [meal, minutes] of [["brunch", 20], ["", 20], ["lunch", 0], ["lunch", -5], ["lunch", 1441]]) {
        await expect(saveAll(PERSON_A, meal, minutes, true, [{ id: TWO, food: PERSON_A, amount: 5 }]), `${meal} ${minutes}`).rejects.toThrow("violates check constraint");
      }
      await expect(saveAll(PERSON_A, "dinner", 30, null, [{ id: TWO, amount: 5 }])).rejects.toMatchObject({ code: "P0002" });
      expect([await everything("recipes"), await everything("recipe_items")]).toEqual(before);
      await saveAll(PERSON_A, "snack", 1440, false);
      expect(await details()).toEqual([{ name: "Curry", meal: "snack", minutes: 1440, vegetarian: false }]);
    });

    test("nur im eigenen Rezept und nur mit Anmeldung", async () => {
      await saveAll(PERSON_A, "lunch", 20, true);
      const before = [await everything("recipes"), await everything("recipe_items")];
      await expect(saveAll(PERSON_B, "dinner", 5, false, [{ id: TWO, food: PERSON_B, amount: 1 }])).rejects.toThrow("row-level security");
      await as(PERSON_B, "update public.recipes set meal = 'snack' where person_id <> $1", [PERSON_B]);
      const args = [RECIPE, [{ id: ONE, food: FOOD, amount: 1 }]];
      await expect(queryAs(db, "anon", null, "select public.save_recipe($1, 'x', 1, $2, null, null, null)", args)).rejects.toThrow("permission denied");
      await expect(queryAs(db, "authenticated", { role: "authenticated" }, "select public.save_recipe($1, 'x', 1, $2, null, null, null)", args)).rejects.toThrow("row-level security");
      expect([await everything("recipes"), await everything("recipe_items")]).toEqual(before);
    });
  });

  test("fehlt ein Produkt oder eine Zutat, ändert sich nichts", async () => {
    await save(PERSON_A, RECIPE, [{ id: ONE, food: FOOD, amount: 250 }]);
    const before = [await everything("recipes"), await everything("recipe_items")];
    for (const missing of [{ id: TWO, amount: 1 }, { id: PERSON_B, amount: 1 }, { id: TWO, food: PERSON_B, amount: 1 }, { id: TWO, food: "00000000-0000-4000-8000-000000000000", amount: 1 }, { amount: 1 }]) {
      await expect(save(PERSON_A, RECIPE, [{ id: ONE, amount: 100 }, missing], "Anders", 4)).rejects.toMatchObject({ code: "P0002" });
    }
    expect([await everything("recipes"), await everything("recipe_items")]).toEqual(before);
  });

  test("dieselbe Änderung ein zweites Mal ergibt dasselbe Rezept, eine veraltete Fassung geht nicht", async () => {
    await save(PERSON_A, RECIPE, [{ id: ONE, food: PERSON_A, amount: 80 }, { id: TWO, food: FOOD, amount: 300 }]);
    // Die erste Zutat fällt weg, dahinter kommt eine neue. Danach steht an jeder Stelle etwas anderes.
    const change = [{ id: TWO, amount: 300 }, { id: THREE, food: PERSON_A, amount: 2 }];
    await save(PERSON_A, RECIPE, change);
    const once = await items(RECIPE);
    expect(once).toMatchObject([{ position: 0, name: "Hafermilch", amount: 300 }, { position: 1, name: "Hafermüsli", amount: 2 }]);
    await save(PERSON_A, RECIPE, change);
    expect(await items(RECIPE)).toEqual(once);
    // Ein zweites Gerät hat noch die alte Fassung offen.
    await expect(save(PERSON_A, RECIPE, [{ id: ONE, amount: 90 }, { id: TWO, amount: 200 }])).rejects.toMatchObject({ code: "P0002" });
    expect(await items(RECIPE)).toEqual(once);
  });

  test("0 und 41 Zutaten gehen nicht, 40 schon", async () => {
    const many = (count: number) => Array.from({ length: count }, () => ({ id: crypto.randomUUID(), food: FOOD, amount: 1 }));
    for (const list of [[], many(41), {}]) await expect(save(PERSON_A, RECIPE, list)).rejects.toMatchObject({ code: "22023" });
    expect((await db.query("select 1 from public.recipes where id = $1", [RECIPE])).rows).toEqual([]);
    await save(PERSON_A, RECIPE, many(40));
    expect(await items(RECIPE)).toHaveLength(40);
  });

  test("die Kennung eines fremden Rezepts ändert nichts, auch nicht mit behaltenen Zutaten", async () => {
    const before = [await everything("recipes"), await everything("recipe_items")];
    await expect(save(PERSON_B, PERSON_A, [{ id: ONE, food: PERSON_B, amount: 1 }], "Fremd")).rejects.toThrow("row-level security");
    await expect(save(PERSON_B, PERSON_A, [{ id: PERSON_A, amount: 1 }], "Fremd")).rejects.toThrow("row-level security");
    expect([await everything("recipes"), await everything("recipe_items")]).toEqual(before);
  });

  test("ohne Anmeldung lässt sich nichts speichern", async () => {
    await expect(queryAs(db, "anon", null, "select public.save_recipe($1, 'x', 1, $2)", [RECIPE, [{ id: ONE, food: FOOD, amount: 1 }]])).rejects.toThrow("permission denied");
    await expect(queryAs(db, "authenticated", { role: "authenticated" }, "select public.save_recipe($1, 'x', 1, $2)", [RECIPE, [{ id: ONE, food: FOOD, amount: 1 }]])).rejects.toThrow("row-level security");
  });

  test("eine Zutat gehört immer zur Person ihres Rezepts", async () => {
    await expect(db.query("insert into public.recipe_items (recipe_id, id, person_id, position, name, amount) values ($1, $2, $2, 1, 'x', 1)", [PERSON_A, PERSON_B])).rejects.toThrow("foreign key");
    await expect(as(PERSON_B, "insert into public.recipe_items (recipe_id, id, position, name, amount) values ($1, gen_random_uuid(), 1, 'x', 1)", [PERSON_A])).rejects.toThrow("foreign key");
    await as(PERSON_A, "delete from public.recipes");
    expect((await db.query("select person_id from public.recipe_items")).rows).toEqual([{ person_id: PERSON_B }]);
  });

  test("abhaken, umbenennen und löschen geht nur bei eigenen Einträgen", async () => {
    await as(PERSON_A, "update public.shopping_items set done = true");
    await expect(as(PERSON_A, "update public.shopping_items set name = 'x'")).rejects.toThrow("permission denied");
    await as(PERSON_A, "update public.recipes set name = 'Müsli', portions = 1");
    expect((await db.query("select person_id, done from public.shopping_items order by person_id")).rows).toEqual([{ person_id: PERSON_A, done: true }, { person_id: PERSON_B, done: false }]);
    expect((await db.query("select person_id, name from public.recipes order by person_id")).rows).toEqual([{ person_id: PERSON_A, name: "Müsli" }, { person_id: PERSON_B, name: "Porridge" }]);
    await expect(as(PERSON_A, "insert into public.shopping_items (id, name) values ($1, 'x')", [PERSON_B])).rejects.toThrow("duplicate key");
  });

  test("ein eingetragenes Rezept hat Name und Kennung oder keins von beidem", async () => {
    const log = (change: Row) => db.query(...insertSql("food_log", { ...TABLES.food_log!.row(PERSON_A), id: RECIPE, ...change }));
    await expect(log({ recipe: "Porridge" })).rejects.toThrow("violates check constraint");
    await expect(log({ recipe_log: RECIPE })).rejects.toThrow("violates check constraint");
    await expect(log({ water: true, unit: "ml", kcal: null, recipe: "Porridge", recipe_log: RECIPE })).rejects.toThrow("violates check constraint");
    await expect(log({ recipe: "", recipe_log: RECIPE })).rejects.toThrow("violates check constraint");
    await log({ recipe: "Porridge", recipe_log: RECIPE });
  });

  test.each([
    ["recipes", "keine Portion", { portions: 0 }], ["recipes", "51 Portionen", { portions: 51 }], ["recipes", "leerer Name", { name: "" }], ["recipes", "zu langer Name", { name: "x".repeat(101) }],
    ["recipe_items", "Menge 0", { amount: 0 }], ["recipe_items", "Menge über 5000", { amount: 5000.1 }], ["recipe_items", "Stelle 40", { position: 40 }],
    ["recipe_items", "Einheit kg", { unit: "kg" }], ["recipe_items", "zu viele kcal", { kcal: 900.1 }], ["recipe_items", "Zucker über Kohlenhydraten", { carbohydrates: 1, sugars: 2 }],
    ["shopping_items", "Menge ohne Einheit", { amount: 100 }], ["shopping_items", "Einheit ohne Menge", { unit: "g" }], ["shopping_items", "Menge 0", { amount: 0, unit: "g" }],
    ["shopping_items", "Einheit Stück", { amount: 2, unit: "Stück" }], ["shopping_items", "leerer Name", { name: "" }],
  ])("%s lehnt ab: %s", async (table, _name, change) => {
    await db.exec(`truncate public.${table} cascade`);
    await expect(wrong(table, change)).rejects.toThrow("violates check constraint");
  });

  test("Grenzwerte sind erlaubt", async () => {
    await db.exec("truncate public.recipes, public.recipe_items, public.recipe_photos, public.shopping_items");
    await wrong("recipes", { portions: 50, name: "ü".repeat(100) });
    await db.query(...insertSql("recipe_items", { ...TABLES.recipe_items!.row(PERSON_A), recipe_id: RECIPE, position: 39, amount: 5000, unit: "ml", kcal: 900 }));
    await wrong("shopping_items", { amount: 99999.9, unit: "ml" });
  });
});

describe("eigene Lebensmittel", () => {
  const NEW_ID = "00000000-0000-4000-8000-0000000000ff";
  const CODE = "2001234567893";
  const insert = "insert into public.foods (id, name) values ($1, 'Apfel')";
  const as = (person: string, sql: string, params?: unknown[]) => queryAs(db, "authenticated", signedIn(person), sql, params);
  const wrong = (change: Row) => db.query(...insertSql("foods", { ...TABLES.foods!.row(PERSON_A), id: NEW_ID, code: null, ...change }));

  test("anlegen: die Person kommt aus der Anmeldung, Einheit g und unbekannte Werte bleiben leer", async () => {
    await as(PERSON_A, insert, [NEW_ID]);
    expect((await db.query("select person_id, code, unit, kcal, fat, salt from public.foods where id = $1", [NEW_ID])).rows).toEqual([
      { person_id: PERSON_A, code: null, unit: "g", kcal: null, fat: null, salt: null },
    ]);
  });

  test("anlegen geht nicht ohne Person und nicht ohne Anmeldung", async () => {
    await expect(queryAs(db, "authenticated", { role: "authenticated" }, insert, [NEW_ID])).rejects.toThrow(/row-level security|null value/);
    await expect(queryAs(db, "anon", null, insert, [NEW_ID])).rejects.toThrow("permission denied");
  });

  test("die Person lässt sich weder mitschicken noch ändern", async () => {
    const before = await everything("foods");
    await expect(as(PERSON_A, "insert into public.foods (id, person_id, name) values ($1, $2, 'Apfel')", [NEW_ID, PERSON_A])).rejects.toThrow("permission denied");
    await expect(as(PERSON_A, "update public.foods set person_id = $1", [PERSON_B])).rejects.toThrow("permission denied");
    expect(await everything("foods")).toEqual(before);
  });

  test("ändern und löschen trifft nur eigene Zeilen, auch ohne Einschränkung im Befehl", async () => {
    await as(PERSON_A, "update public.foods set name = 'Dinkelmüsli', kcal = 360");
    expect((await db.query("select person_id, name, kcal from public.foods order by person_id")).rows).toEqual([
      { person_id: PERSON_A, name: "Dinkelmüsli", kcal: 360 },
      { person_id: PERSON_B, name: "Hafermüsli", kcal: 372.5 },
    ]);
    await as(PERSON_A, "delete from public.foods");
    expect((await db.query("select person_id from public.foods")).rows).toEqual([{ person_id: PERSON_B }]);
  });

  test("die Kennung eines fremden Produkts überschreibt es nicht", async () => {
    const before = await everything("foods");
    await expect(as(PERSON_A, insert, [PERSON_B])).rejects.toThrow("duplicate key");
    expect((await as(PERSON_A, "update public.foods set name = 'x' where id = $1 returning id", [PERSON_B])).rows).toEqual([]);
    expect(await everything("foods")).toEqual(before);
  });

  test("zwei Personen dürfen dieselbe Nummer haben, eine Person nur einmal, ohne Nummer beliebig oft", async () => {
    expect((await db.query("select count(*)::int as n from public.foods where code = $1", [CODE])).rows).toEqual([{ n: 2 }]);
    await expect(as(PERSON_A, "insert into public.foods (id, code, name) values ($1, $2, 'Apfel')", [NEW_ID, CODE])).rejects.toThrow("duplicate key");
    await as(PERSON_A, insert, [NEW_ID]);
    await as(PERSON_A, insert, ["00000000-0000-4000-8000-0000000000fe"]);
    expect((await as(PERSON_A, "select code from public.foods order by code")).rows).toEqual([{ code: CODE }, { code: null }, { code: null }]);
  });

  test.each([
    ["kcal unter 0", { kcal: -0.1 }], ["zu viele kcal", { kcal: 900.1 }], ["kcal NaN", { kcal: "NaN" }],
    ["Fett unter 0", { fat: -0.01 }], ["mehr als 100 g Fett", { fat: 100.01 }], ["Fett NaN", { fat: "NaN" }],
    ["mehr als 100 g Salz", { salt: 100.01 }], ["Eiweiß NaN", { protein: "NaN" }], ["Ballaststoffe unter 0", { fiber: -1 }],
    ["gesättigte Fette über dem Fett", { fat: 2, saturated_fat: 2.01 }], ["Zucker über den Kohlenhydraten", { carbohydrates: 10, sugars: 10.01 }],
    ["leerer Name", { name: "" }], ["zu langer Name", { name: "ü".repeat(101) }], ["leere Marke", { brand: "" }], ["zu lange Marke", { brand: "x".repeat(101) }],
    ["Nummer mit 7 Ziffern", { code: "1234567" }], ["Nummer mit 12 Ziffern", { code: "036000291452" }], ["Nummer mit Buchstaben", { code: "200123456789x" }],
    ["Nummer mit Leerzeichen", { code: " 2001234567893" }], ["Einheit kg", { unit: "kg" }],
  ])("Produkt wird abgelehnt: %s", async (_, change) => {
    await expect(wrong(change)).rejects.toThrow("violates check constraint");
  });

  test("Grenzwerte sind erlaubt, ein Teil darf so groß sein wie das Ganze", async () => {
    await wrong({ code: "20012348", name: "ü".repeat(100), brand: "x", unit: "ml", kcal: 900, fat: 100, saturated_fat: 100, carbohydrates: 0, sugars: 0, fiber: 0, protein: 100, salt: 0 });
    await db.query(...insertSql("foods", { person_id: PERSON_A, id: "00000000-0000-4000-8000-0000000000fe", code: "12345678901231", name: "x" }));
    expect((await db.query("select kcal, fat, saturated_fat, sugars from public.foods where id = $1", [NEW_ID])).rows).toEqual([{ kcal: 900, fat: 100, saturated_fat: 100, sugars: 0 }]);
  });
});

describe("Einwilligung", () => {
  const agree = (person: string | null, version: string | null) =>
    queryAs(db, "authenticated", person ? signedIn(person) : { role: "authenticated" }, "insert into public.consents (version) values ($1) returning person_id, version, agreed_at = now() as now", [version]);

  test("gilt für die eigene Person und ab jetzt, je Fassung einmal", async () => {
    expect((await agree(PERSON_A, "2027-02-28")).rows).toEqual([{ person_id: PERSON_A, version: "2027-02-28", now: true }]);
    const before = await everything("consents");
    await expect(agree(PERSON_A, "2027-02-28")).rejects.toMatchObject({ code: "23505" }); // So erkennt die App, dass schon zugestimmt ist.
    await expect(agree(null, "2027-02-28")).rejects.toThrow("row-level security");
    expect(await everything("consents")).toEqual(before);
  });

  test.each(["", "neu", "2027-1-1", "2027-00-10", "2027-13-10", "2027-10-00", "2027-10-32", " 2027-01-10", "2027-01-10\n", "2027-01-10a", null])("Fassung wird abgelehnt: %j", async (version) => {
    await expect(agree(PERSON_A, version)).rejects.toThrow(/violates (check|not-null) constraint/);
  });
});

describe("alle eigenen Daten", () => {
  const as = (person: string | null, sql: string) => queryAs(db, "authenticated", person ? signedIn(person) : { role: "authenticated" }, sql);
  const exportOf = async (person: string | null) => (await as(person, "select public.export_my_data() as data")).rows[0] as { data: Record<string, Row[]> };

  test("Herunterladen enthält jede Tabelle, aber nur eigene Zeilen", async () => {
    const { data } = await exportOf(PERSON_A);
    expect(Object.keys(data).sort()).toEqual([...EXPORTED].sort());
    for (const [table, { row }] of Object.entries(ALL_TABLES)) {
      // Den Garmin-Schlüssel bekommt auch die eigene Person nicht zurück.
      const { person_id, encrypted_key, ...own } = row(PERSON_A);
      if (encrypted_key) expect(JSON.stringify(data)).not.toContain(encrypted_key);
      expect(data[table]).toHaveLength(1);
      expect(Object.keys(data[table]![0]!)).toEqual(expect.arrayContaining(Object.keys(own)));
      expect(JSON.stringify(data)).not.toContain(PERSON_B);
      expect(data[table]![0]).not.toHaveProperty("person_id", person_id);
    }
  });

  test("Herunterladen lässt auch bei vielen Zeilen nichts aus", async () => {
    await db.query("insert into public.daily_metrics (person_id, day, metric, source, value, time_zone) select $1, date '2020-01-01' + n, 'steps', 'apple', 100, 'Europe/Berlin' from generate_series(1, 1500) n", [PERSON_A]);
    expect((await exportOf(PERSON_A)).data.daily_metrics).toHaveLength(1501);
  });

  test("Löschen entfernt eigene Zeilen aus jeder Tabelle und lässt die des anderen stehen", async () => {
    const before = Object.fromEntries(await Promise.all(Object.keys(ALL_TABLES).map(async (table) => [table, await everything(table)] as const)));
    await as(PERSON_A, "select public.delete_my_data()");
    for (const table of Object.keys(ALL_TABLES)) expect(await everything(table)).toEqual((before[table] as Row[]).filter(({ person_id }) => person_id === PERSON_B));
  });

  test("ohne Person ist der Download leer, und Löschen trifft nichts", async () => {
    const before = await Promise.all(Object.keys(ALL_TABLES).map(everything));
    expect(Object.values((await exportOf(null)).data)).toEqual(EXPORTED.map(() => []));
    await as(null, "select public.delete_my_data()");
    expect(await Promise.all(Object.keys(ALL_TABLES).map(everything))).toEqual(before);
  });
});

describe("Konto löschen", () => {
  const as = (person: string, sql: string) => queryAs(db, "authenticated", signedIn(person), sql);
  const remove = (person: string) => as(person, "select public.delete_my_account()");
  const profileOf = (person: string) => CLOSED.profiles!.row(person) as Record<"id" | "username" | "picture", string>;
  const emailOf = (person: string) => `${person.slice(-1)}@example.test`;
  const circleOf = async (person: string) => ((await as(person, "select public.my_circle() as data")).rows[0] as { data: Record<string, Row[]> }).data;
  const [ALONE, FOREIGN] = ["00000000-0000-4000-8000-0000000000ab", "00000000-0000-4000-8000-0000000000ac"];

  /** Was die Anmeldung zu einer Person speichert. Eine neue Tabelle in auth muss hier stehen, sonst scheitert der erste Test. */
  const AUTH: Record<string, (person: string) => Row> = {
    identities: (user_id) => ({ user_id, identity_data: JSON.stringify({ sub: user_id, email: emailOf(user_id) }) }),
    sessions: (user_id) => ({ id: user_id, user_id }),
    refresh_tokens: (user_id) => ({ user_id, session_id: user_id }),
    one_time_tokens: (user_id) => ({ user_id, relates_to: emailOf(user_id) }),
    flow_state: (user_id) => ({ user_id }),
    audit_log_entries: (actor_id) => ({ payload: JSON.stringify({ actor_id, actor_username: emailOf(actor_id), action: "login", log_type: "account" }) }),
  };

  const tableNames = async () => (await db.query<{ name: string }>("select schemaname || '.' || tablename as name from pg_tables where schemaname in ('public', 'auth') order by 1")).rows.map(({ name }) => name);
  /** Jede Zeile aus public und auth als Text, davor ihre Tabelle. Neue Tabellen und Spalten sind von selbst dabei. */
  const allRows = async () => {
    const found = [];
    for (const name of await tableNames()) found.push(...(await db.query<{ row: string }>(`select '${name} ' || t::text as row from ${name} t order by 1`)).rows.map(({ row }) => row));
    return found;
  };
  /** Zeilen, in denen irgendetwas auf die Person hinweist: Konto, E-Mail, öffentliche Kennung, Name, Bild oder Schlüssel. */
  const about = (person: string, rows: string[]) => {
    const { id, username, picture } = profileOf(person);
    return rows.filter((row) => [person, emailOf(person), id, username, picture, person.slice(-1).repeat(64)].some((trace) => row.includes(trace)));
  };
  const tablesIn = (rows: string[]) => [...new Set(rows.map((row) => row.split(" ")[0]))];

  beforeEach(async () => {
    await db.exec(`truncate ${Object.keys(AUTH).map((table) => `auth.${table}`).join(", ")}`);
    for (const [table, row] of Object.entries(AUTH)) for (const person of [PERSON_A, PERSON_B]) await db.query(...insertSql(table, row(person), "auth"));
    await db.query("insert into public.friendships (person_a, person_b, requested_by, accepted_at) values ($1, $2, $1, now())", [PERSON_A, PERSON_B]);
    // A leitet, B ist dabei.
    await db.query("insert into public.groups (id, name, metrics) values ($1, 'Lauftreff', '{steps}')", [GROUP]);
    await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $2, 1, now()), ($1, $3, 2, now())", [GROUP, PERSON_A, PERSON_B]);
    // B hat sie gestartet, beide machen mit.
    await db.query("insert into public.challenges (id, group_id, kind, metric, start_day, days, goal, created_by) values ($1, $2, 'race', 'steps', current_date, 7, 70000, $3)", [CHALLENGE, GROUP, PERSON_B]);
    await db.query("insert into public.challenge_people (challenge_id, group_id, person_id) values ($1, $2, $3), ($1, $2, $4)", [CHALLENGE, GROUP, PERSON_A, PERSON_B]);
    // Beide teilen etwas.
    for (const [person, id] of [[PERSON_A, ITEM], [PERSON_B, CHALLENGE]] as const) await db.query(...insertSql("shared_items", { ...SHARED.shared_items!.row(person), id }));
  });

  test("danach ist die Person in keiner Tabelle mehr zu finden, und bei den anderen fehlt nichts", async () => {
    const before = await allRows();
    // Gegenprobe: Vorher stand sie in jeder. Fehlt hier eine neue Tabelle, braucht sie eine Zeile der Person, damit dieser Test sie wirklich prüft.
    expect(tablesIn(about(PERSON_A, before))).toEqual((await tableNames()).filter((name) => !["public.groups", "public.challenges"].includes(name)));
    await remove(PERSON_A);
    const traces = new Set(about(PERSON_A, before));
    expect(await allRows()).toEqual(before.filter((row) => !traces.has(row)));
  });

  test("die Leitung geht über, eine Gruppe ohne Mitglieder verschwindet, und Einladungen von der Person nennen sie nicht mehr", async () => {
    await db.query(...insertSql("profiles", CLOSED.profiles!.row(PERSON_C)));
    await db.query("insert into public.groups (id, name, metrics) values ($1, 'Allein', '{steps}'), ($2, 'Fremde', '{steps}')", [ALONE, FOREIGN]);
    await db.query(`insert into public.group_members (group_id, person_id, slot, invited_by, joined_at) values
      ($1, $6, 3, $4, null), ($2, $4, 1, null, now()), ($2, $5, 2, $4, null), ($3, $5, 1, null, now()), ($3, $4, 2, $5, null)`, [GROUP, ALONE, FOREIGN, PERSON_A, PERSON_B, PERSON_C]);
    const seen = async () => {
      const { groups, invitations } = await circleOf(PERSON_B);
      return { groups: groups!.map(({ name, lead, members, invited }) => [name, lead, (members as Row[]).length, (invited as Row[]).length]), invitations: invitations!.map(({ name }) => name) };
    };
    expect(await seen()).toEqual({ groups: [["Fremde", true, 1, 1], ["Lauftreff", false, 2, 1]], invitations: ["Allein"] });
    await remove(PERSON_A);
    expect(await seen()).toEqual({ groups: [["Fremde", true, 1, 0], ["Lauftreff", true, 1, 1]], invitations: [] });
    expect((await circleOf(PERSON_C)).invitations).toMatchObject([{ name: "Lauftreff", by: null }]);
    expect((await everything("groups")) as Row[]).toHaveLength(2);
    expect(about(PERSON_A, await allRows())).toEqual([]);
  });

  test("zweimal gelöscht ist kein Fehler und trifft niemanden sonst", async () => {
    await remove(PERSON_A);
    const after = await allRows();
    await remove(PERSON_A);
    expect(await allRows()).toEqual(after);
  });

  test.each([["ohne Anmeldung", "anon"], ["mit dem Schlüssel des Servers", "service_role"]] as const)("geht nicht %s", async (_, role) => {
    const before = await allRows();
    await expect(queryAs(db, role, signedIn(PERSON_A), "select public.delete_my_account()")).rejects.toThrow("permission denied for function delete_my_account");
    expect(await allRows()).toEqual(before);
  });

  // Der Reihe nach: das letzte Löschen in delete_my_data(), dann das Konto und die drei Tabellen, die nicht daran hängen.
  test.each(["public.settings", "auth.users", "auth.refresh_tokens", "auth.flow_state", "auth.audit_log_entries"])("scheitert es bei %s, ist noch alles da", async (table) => {
    const before = await allRows();
    await db.exec(`create function public.refuse() returns trigger language plpgsql as $$ begin raise exception 'abgebrochen'; end $$;
      create trigger refuse before delete on ${table} for each statement execute function public.refuse();`);
    try {
      await expect(remove(PERSON_A)).rejects.toThrow("abgebrochen");
    } finally {
      await db.exec("drop function public.refuse() cascade");
    }
    expect(await allRows()).toEqual(before);
  });

  test("fehlt bei Supabase eine Tabelle, wird nichts halb gelöscht", async () => {
    const before = await allRows();
    await db.exec("alter table auth.audit_log_entries rename to weg");
    try {
      await expect(remove(PERSON_A)).rejects.toThrow("does not exist");
    } finally {
      await db.exec("alter table auth.weg rename to audit_log_entries");
    }
    expect(await allRows()).toEqual(before);
  });

  test("aus dem Protokoll der Anmeldung verschwindet nur, was die Person betrifft, auch wenn der Server gehandelt hat", async () => {
    const SERVER = { actor_id: "00000000-0000-0000-0000-000000000000", actor_username: "service_role" };
    const gone = [
      { ...SERVER, traits: { user_id: PERSON_A, user_email: "alt@example.test" } }, // vor einer neuen E-Mail-Adresse
      { ...SERVER, traits: { user_email: emailOf(PERSON_A) } },
      { actor_id: FOREIGN, actor_username: emailOf(PERSON_A) }, // ein früheres Konto mit derselben Adresse
    ];
    // Adressen, in denen die gelöschte nur vorkommt, und Einträge ohne Inhalt.
    const others = [{ ...SERVER, traits: { user_id: PERSON_B, user_email: emailOf(PERSON_B) } }, { actor_id: FOREIGN, actor_username: "aa@example.test" }, { ...SERVER, traits: { user_email: "a@example.test.example" } }, { ...SERVER, traits: "a" }, [], null];
    await db.exec("truncate auth.audit_log_entries");
    for (const payload of [...gone, ...others]) await db.query("insert into auth.audit_log_entries (payload) values ($1)", [payload && JSON.stringify(payload)]);
    await remove(PERSON_A);
    const { rows } = await db.query<{ payload: unknown }>("select payload from auth.audit_log_entries");
    expect(rows.map(({ payload }) => payload)).toEqual(others);
  });

  test("auch eine angefangene Verknüpfung mit dem Konto und ein Token ohne Sitzung verschwinden", async () => {
    await db.query("insert into auth.flow_state (linking_target_id) values ($1), ($2)", [PERSON_A, PERSON_B]);
    await db.query("insert into auth.refresh_tokens (user_id) values ($1), ($2)", [PERSON_A, PERSON_B]);
    await remove(PERSON_A);
    expect((await db.query("select coalesce(user_id, linking_target_id) as person from auth.flow_state union all select user_id::uuid from auth.refresh_tokens")).rows).toEqual(Array(4).fill({ person: PERSON_B }));
  });

  test("wartet zuerst auf laufende Übertragungen, dann kommt das Konto und erst danach das Protokoll", async () => {
    // Sonst bliebe von einer Übertragung oder Anmeldung im selben Moment etwas übrig. Mit einer Verbindung ist das nicht zu sehen, nur die Sperre und der Quelltext.
    // Von Hand mit mehreren Verbindungen in Postgres 17 geprüft: Übertragung, Import, Anmeldung und zweites Löschen, jeweils kurz davor und mittendrin.
    const locks = await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(signedIn(PERSON_A))]);
      await tx.exec("set local role authenticated; select public.delete_my_account()");
      return (await tx.query("select mode from pg_locks where relation = 'public.ingest_keys'::regclass and granted and mode = 'AccessExclusiveLock'")).rows;
    });
    expect(locks).toHaveLength(1);
    const { rows } = await db.query("select prosrc ~ 'delete_my_data\\(\\);.*delete from auth\\.users .*delete from auth\\.refresh_tokens .*delete from auth\\.flow_state .*delete from auth\\.audit_log_entries ' as sorted from pg_proc where proname = 'delete_my_account'");
    expect(rows).toEqual([{ sorted: true }]);
  });

  test("löscht der Betreiber das Konto von Hand, bleibt nur etwas, wo auch bei Supabase nichts am Konto hängt", async () => {
    await db.query("delete from auth.users where id = $1", [PERSON_A]);
    expect(tablesIn(about(PERSON_A, await allRows()))).toEqual(["auth.audit_log_entries", "auth.flow_state"]);
    expect((await circleOf(PERSON_B)).groups).toMatchObject([{ name: "Lauftreff", lead: true }]);
  });

  test("ruft der Betreiber die Funktion im Namen der Person auf, bleibt gar nichts", async () => {
    await db.exec(`select set_config('request.jwt.claims', '{"sub":"${PERSON_A}"}', true); select public.delete_my_account();`);
    expect(about(PERSON_A, await allRows())).toEqual([]);
    expect(about(PERSON_B, await allRows())).not.toEqual([]);
  });

  describe("ein altes Zugriffstoken", () => {
    let left: string[];
    beforeEach(async () => {
      await remove(PERSON_A);
      left = await allRows();
    });

    test.each(Object.keys(TABLES))("%s: nichts zu lesen, zu speichern, zu ändern oder zu löschen", async (table) => {
      const { rows } = await db.query<{ name: string; right: string }>("select column_name as name, privilege_type as right from information_schema.column_privileges where table_schema = 'public' and table_name = $1 and grantee = 'authenticated'", [table]);
      const allowed = (right: string) => rows.filter((column) => column.right === right).map(({ name }) => name);
      expect((await as(PERSON_A, `select ${TABLES[table]!.columns ?? "*"} from public.${table}`)).rows).toEqual([]);
      expect((await as(PERSON_A, `delete from public.${table}`)).affectedRows).toBe(0);
      for (const column of allowed("UPDATE")) expect((await as(PERSON_A, `update public.${table} set ${column} = ${column}`)).affectedRows).toBe(0);
      // So wie die App es schickt: nur erlaubte Spalten, ohne Person. Was sie nie selbst anlegt, geht ohnehin nicht.
      const row = TABLES[table]!.row(PERSON_A);
      const sent = Object.fromEntries(Object.entries(row).filter(([column]) => allowed("INSERT").includes(column)));
      const insert = queryAs(db, "authenticated", signedIn(PERSON_A), ...insertSql(table, Object.keys(sent).length ? sent : row));
      await expect(insert).rejects.toThrow(/row-level security|null value|permission denied/);
      expect(await allRows()).toEqual(left);
    });

    const { id, picture } = profileOf(PERSON_B);
    const item = JSON.stringify([{ id: ALONE, food: PERSON_B, amount: 1 }]);
    /** Jede Funktion für Angemeldete: womit das Token sie aufruft und was es bekommt, null oder leer heißt nichts. Neue müssen hier stehen. */
    const FUNCTIONS: Record<string, [args: string, answer: unknown]> = {
      answer_friend: [`'${id}', true`, false],
      answer_invite: [`'${GROUP}', true, '{steps}'`, false],
      compare_group: [`'${GROUP}'`, null],
      connect_garmin: [`'${GARMIN_KEY}', 'Europe/Berlin'`, "42501"], // abgelehnt von der Zugriffsregel
      create_challenge: [`'${ALONE}', '${GROUP}', 'race', 'steps', 7, 70000`, "gone"],
      create_group: [`'${ALONE}', 'Neu', '{steps}'`, "no_name"],
      current_person: ["", null],
      delete_challenge: [`'${CHALLENGE}'`, false],
      delete_my_account: ["", ""],
      delete_my_data: ["", ""],
      export_my_data: ["", Object.fromEntries(EXPORTED.map((name) => [name, []]))],
      invite_to_group: [`'${GROUP}', '${id}'`, "gone"],
      join_challenge: [`'${CHALLENGE}', true, 'steps'`, false],
      leave_group: [`'${GROUP}'`, ""],
      may_invite: ["", false],
      my_challenges: ["", []],
      my_circle: ["", { profile: null, friends: [], incoming: [], outgoing: [], groups: [], invitations: [] }],
      my_habits: ["", []],
      my_shared_items: ["", []],
      picture_of: [`'${picture}'`, null],
      remove_friend: [`'${id}'`, null],
      remove_member: [`'${GROUP}', '${id}'`, false],
      rename_group: [`'${GROUP}', 'Gekapert'`, false],
      request_friend: [`'${id}'`, "no_name"],
      save_recipe: [`'${ALONE}', 'Suppe', 2, '${item}'`, "42501"], // abgelehnt von der Zugriffsregel
      "save_recipe mit Angaben": [`'${ALONE}', 'Suppe', 2, '${item}', 'lunch', 20, true`, "42501"],
      save_recipe_photo: [`'${PERSON_B}', '${ALONE}', 'neu'`, false],
      search_people: ["'per'", []],
      set_picture: [`'${ALONE}', 'neu'`, false],
      set_username: ["'neu'", "23502"], // abgelehnt, weil die Person fehlt
      share_item: [`'${ALONE}', '${GROUP}', 'plan', '${ITEM}'`, "gone"],
      take_shared_item: [`'${ITEM}'`, "gone"],
      withdraw_shared_item: [`'${ITEM}'`, false],
    };

    test("jede Funktion für Angemeldete steht in der Liste", async () => {
      const { rows } = await db.query("select proname as name from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'execute') order by proname");
      expect(rows).toEqual(Object.keys(FUNCTIONS).sort().map((name) => ({ name: name.split(" ")[0] })));
    });

    test.each(Object.entries(FUNCTIONS))("%s verrät nichts und ändert nichts", async (name, [args, answer]) => {
      const answered = await as(PERSON_A, `select public.${name.split(" ")[0]}(${args}) as answer`).then(({ rows }) => (rows[0] as { answer: unknown }).answer, (error: { code: string }) => error.code);
      expect(answered).toEqual(answer);
      expect(await allRows()).toEqual(left);
    });

    test("auch der Server kann für die Person nichts mehr speichern, weder beim Import noch mit ihrem alten Schlüssel", async () => {
      const { rows } = await db.query<{ name: string }>("select table_name as name from information_schema.role_table_grants where table_schema = 'public' and grantee = 'service_role' and privilege_type = 'INSERT' order by 1");
      expect(rows).not.toHaveLength(0);
      for (const { name } of rows) await expect(queryAs(db, "service_role", null, ...insertSql(name, ALL_TABLES[name]!.row(PERSON_A))), name).rejects.toMatchObject({ code: "23503" });
      const key = PERSON_A.slice(-1).repeat(64);
      const asServer = async (sql: string) => ((await queryAs(db, "service_role", null, `select public.${sql} as answer`, [key])).rows[0] as { answer: unknown }).answer;
      expect(await asServer("save_ingest($1, 'Europe/Berlin', '[]', 0)")).toBeNull();
      expect(await asServer("ask_health_values($1, '2026-01-15', '{heart_rate}')")).toBe(false);
      expect(await asServer("save_health_values($1, 'Europe/Berlin', 'heart_rate', '2026-01-15', 'count/min', '[]')")).toBe(false);
      expect(await allRows()).toEqual(left);
    });
  });
});

describe.each(Object.entries(TABLES))("%s", (table, { readable, columns, row, change }) => {
  const read = `select ${columns ?? "*"} from public.${table}`;

  test(readable ? "eigene Zeilen sind lesbar, fremde nicht" : "auch eigene Zeilen sind nicht lesbar", async () => {
    const own = queryAs(db, "authenticated", signedIn(PERSON_A), read);
    if (!readable) return expect(own).rejects.toThrow("permission denied");
    expect((await own).rows).toMatchObject([{ person_id: PERSON_A }]);
  });

  test("gezielte Suche nach der anderen Person findet nichts", async () => {
    const foreign = queryAs(db, "authenticated", signedIn(PERSON_A), `${read} where person_id = $1`, [PERSON_B]);
    if (!readable) return expect(foreign).rejects.toThrow("permission denied");
    expect((await foreign).rows).toEqual([]);
  });

  test.each([
    ["ohne Person", { role: "authenticated", aal: "aal1" }],
    ["ganz ohne Angaben", null],
  ])("keine Daten: %s", async (_, claims) => {
    const attempt = queryAs(db, "authenticated", claims, read);
    if (!readable) return expect(attempt).rejects.toThrow("permission denied");
    expect((await attempt).rows).toEqual([]);
  });

  test("ohne Anmeldung nicht lesbar", async () => {
    await expect(queryAs(db, "anon", null, read)).rejects.toThrow("permission denied");
  });

  test.each([
    ["ohne Anmeldung", "anon", null],
    ["mit eigenem Konto", "authenticated", signedIn(PERSON_A)],
    ["mit dem Konto des anderen", "authenticated", signedIn(PERSON_B)],
  ] as const)("Schreiben, Ändern und Leeren scheitern %s", async (_, role, claims) => {
    const before = await everything(table);
    const [sql, params] = insertSql(table, row(PERSON_A));
    await expect(queryAs(db, role, claims, sql, params)).rejects.toThrow("permission denied");
    await expect(queryAs(db, role, claims, `update public.${table} set ${change}`)).rejects.toThrow("permission denied");
    if (role === "anon") await expect(queryAs(db, role, claims, `delete from public.${table}`)).rejects.toThrow("permission denied");
    await expect(queryAs(db, role, claims, `truncate public.${table}`)).rejects.toThrow("permission denied");
    expect(await everything(table)).toEqual(before);
  });

  test("Löschen trifft nur eigene Zeilen, auch ohne Einschränkung im Befehl", async () => {
    const before = (await everything(table)) as Row[];
    await queryAs(db, "authenticated", signedIn(PERSON_A), `delete from public.${table}`);
    expect(await everything(table)).toEqual(before.filter(({ person_id }) => person_id === PERSON_B));
  });
});

test.each([
  ["Ende vor Beginn", { end_at: "2026-01-14T21:00:00Z" }],
  ["Ende gleich Beginn", { end_at: "2026-01-14T22:00:00Z" }],
  ["unbekannte Phase", { phase: "nap" }],
  ["unbekannte Quelle", { source: "fitbit" }],
])("Schlafphase wird abgelehnt: %s", async (_, wrong) => {
  await db.exec("truncate sleep_segments");
  await expect(db.query(...insertSql("sleep_segments", { ...TABLES.sleep_segments!.row(PERSON_A), ...wrong }))).rejects.toThrow("violates check constraint");
});

test("dieselbe Schlafphase kann nicht doppelt entstehen", async () => {
  await expect(db.query(...insertSql("sleep_segments", TABLES.sleep_segments!.row(PERSON_A)))).rejects.toThrow("duplicate key");
});
