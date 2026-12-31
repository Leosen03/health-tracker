import { execFileSync } from "node:child_process";
import type { PGlite } from "@electric-sql/pglite";
import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { jpeg } from "../support/jpeg";
import { createDatabase, restAs } from "../support/supabase";

// Aufgabe 6.2: Angriff über die App. Jede Aktion und jeder Lesezugriff bekommt fremde Kennungen, als hätte jemand sie erraten oder abgefangen.
// Die Datenbank ist echtes Postgres mit den Zugriffsregeln aus den Migrationen. Alle Personen und Werte sind erfunden.
const [A, B, C, D, E] = ["a", "b", "c", "d", "e"].map((end) => `00000000-0000-4000-8000-00000000000${end}`) as [string, string, string, string, string];
const id = (number: number) => `10000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const profile = (person: string) => `20000000-0000-4000-8000-${person.slice(-12)}`;
const [ENTRY, FIELD, HABIT, FOOD, LOG, WORKOUT, PLAN, RECIPE, ITEM, SHOPPING, PHOTO, PICTURE, GROUP, RECIPE_LOG, NEW, CHALLENGE, RECIPE_PHOTO, ITEM_SHARED] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8), id(9), id(10), id(11), id(12), id(13), id(14), id(15), id(16), id(17), id(18)] as const;
const EXERCISE = `eigen-${id(20)}-dr-lm-n`;
const SECRET = "Geheimnis von A";
const GROUP_NAME = "Geheime Gruppe";
const SHARED_NAME = "Geteilter Plan von A";
const CODE = "2001234567893";
const DEVICE = "https://web.push.apple.com/geraet-von-a";
const [SEND_HASH, READ_HASH, INVITE_HASH] = ["a", "b", "c"].map((sign) => sign.repeat(64)) as [string, string, string];
const TODAY = "2026-06-15";
const ZONE = "Europe/Berlin";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from(SECRET)]);

const state = vi.hoisted(() => ({ person: "", db: undefined as unknown as PGlite }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], get: () => undefined, set: vi.fn(), delete: vi.fn() }), headers: async () => new Headers() }));
vi.mock("../../mitteilungen/senden", () => ({ notify: async (endpoint: string) => { throw new Error(`Mitteilung an ${endpoint}`); } }));
vi.mock("../../konto/sitzung", () => ({
  requirePerson: async () => {
    if (!state.person) throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/anmelden;307;" });
    return { id: state.person, email: "angriff@example.test", consent: true };
  },
  getAuthClient: async () => createClient("http://localhost:1", "sb_publishable_test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        const claims = state.person ? { sub: state.person, role: "authenticated", aal: "aal1" } : { role: "authenticated" };
        const { status, data } = await restAs(state.db, claims, init?.method ?? "GET", url, init?.body ? JSON.parse(String(init.body)) : {});
        return Response.json(data, { status });
      },
    },
  }),
}));

const TABLES: Record<string, object | object[]> = {
  profiles: [A, B, C, D, E].map((person) => ({ person_id: person, id: profile(person), username: `person_${person.at(-1)}` })),
  friendships: [B, C, E].map((friend) => ({ person_a: A, person_b: friend, requested_by: A, accepted_at: `${TODAY}T08:00:00Z` })),
  groups: { id: GROUP, name: GROUP_NAME, metrics: ["steps"] },
  // A leitet, B ist dabei, C nur eingeladen. E ist wieder ausgetreten und D gehörte nie dazu.
  group_members: [{ group_id: GROUP, person_id: A, slot: 1, joined_at: `${TODAY}T08:00:00Z` }, { group_id: GROUP, person_id: B, slot: 2, joined_at: `${TODAY}T08:00:00Z` }, { group_id: GROUP, person_id: C, slot: 3, joined_at: null }],
  // Nur A macht mit.
  challenges: { id: CHALLENGE, group_id: GROUP, kind: "race", metric: "steps", start_day: TODAY, days: 7, goal: 70_000, created_by: A },
  challenge_people: { challenge_id: CHALLENGE, group_id: GROUP, person_id: A },
  shared_items: { id: ITEM_SHARED, group_id: GROUP, person_id: A, kind: "plan", source: PLAN, name: SHARED_NAME, content: { days: [{ name: "Tag 1", items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }] }], names: {} } },
  daily_metrics: { person_id: A, day: TODAY, metric: "resting_hr", source: "apple", value: 47.125, time_zone: ZONE },
  sleep_segments: { person_id: A, start_at: `${TODAY}T00:00:00Z`, end_at: `${TODAY}T02:00:00Z`, phase: "deep", source: "apple", time_zone: ZONE },
  sync_runs: { person_id: A, accepted_count: 4, rejected_count: 0 },
  health_values: { person_id: A, metric: "heart_rate", source: "apple", day: TODAY, hour: 24, samples: 1, total: 60, minimum: 60, average: 60, maximum: 60, unit: "count/min", time_zone: ZONE },
  health_requests: { person_id: A, metric: "vo2max", day: TODAY },
  entry_fields: { id: FIELD, person_id: A, name: SECRET, type: "boolean" },
  entries: { id: ENTRY, person_id: A, occurred_at: `${TODAY}T07:00:00Z`, time_zone: ZONE, mood: 4, caffeine_mg: 80, note: SECRET, custom: { [FIELD]: true } },
  weight_profile: { person_id: A, height: 180, age: 30, goal: 75.5 },
  weight_entries: { person_id: A, day: TODAY, weight: 80.4, note: SECRET, details: { photos: { front: PHOTO } } },
  settings: { person_id: A, watch: "apple" },
  reminders: { person_id: A, remind_at: "21:15", time_zone: ZONE },
  push_devices: { person_id: A, endpoint: DEVICE },
  garmin_connections: { person_id: A, encrypted_key: Buffer.from(`verschlüsselt: ${SECRET}`).toString("base64"), time_zone: ZONE },
  habits: { id: HABIT, person_id: A, name: SECRET, weekly_goal: 3 },
  habit_checks: { person_id: A, habit_id: HABIT, day: "2026-06-14" },
  foods: { id: FOOD, person_id: A, code: CODE, name: SECRET, unit: "g", kcal: 100 },
  food_log: [
    { id: LOG, person_id: A, occurred_at: `${TODAY}T07:00:00Z`, time_zone: ZONE, name: SECRET, amount: 50, kcal: 100, recipe: null, recipe_log: null },
    { id: id(21), person_id: A, occurred_at: `${TODAY}T07:00:00Z`, time_zone: ZONE, name: SECRET, amount: 50, kcal: 100, recipe: SECRET, recipe_log: RECIPE_LOG },
  ],
  workouts: { id: WORKOUT, person_id: A, started_at: `${TODAY}T06:00:00Z`, time_zone: ZONE, seconds: 3600, name: SECRET, program: "gym", goal: "build", sets: [{ exercise: "bankdruecken", set: 1, reps: 8, weight: 62.5 }] },
  workout_pulse: { workout_id: WORKOUT, person_id: A, highest: 150, points: Array.from({ length: 10 }, (_, index) => [index * 5, 140]), kcal: null },
  workout_routes: { workout_id: WORKOUT, person_id: A, climb: 40, points: [[0, 0, 0, 0], [30, 40, 50, 15]] },
  training_plans: { id: PLAN, person_id: A, name: SECRET, days: [{ name: "Tag 1", items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }] }] },
  training_goals: { person_id: A, goal: "keep", steps: 8000, runs: 2, run_minutes: 30 },
  training_exercises: { person_id: A, key: EXERCISE, name: SECRET },
  nutrition_goals: { person_id: A, kcal: 2100 },
  recipes: { id: RECIPE, person_id: A, name: SECRET, portions: 2 },
  recipe_items: { recipe_id: RECIPE, person_id: A, id: ITEM, position: 0, name: SECRET, amount: 100, unit: "g", kcal: 100 },
  shopping_items: { id: SHOPPING, person_id: A, name: SECRET, done: false },
  ingest_keys: { key_hash: SEND_HASH, person_id: A },
  read_keys: { key_hash: READ_HASH, person_id: A },
  invite_codes: { code_hash: INVITE_HASH, person_id: A },
  consents: { person_id: A, version: "2027-01-01" },
  weight_photos: { id: PHOTO, person_id: A, content: "" },
  recipe_photos: { recipe_id: RECIPE, id: RECIPE_PHOTO, person_id: A, content: "" },
};

async function reset() {
  const { lock } = await import("../../gewicht/schloss");
  await state.db.exec(`truncate ${Object.keys(TABLES).map((table) => `public.${table}`).join(", ")} cascade`);
  const all = { ...TABLES, weight_photos: { id: PHOTO, person_id: A, content: lock(JPEG, PHOTO) }, recipe_photos: { recipe_id: RECIPE, id: RECIPE_PHOTO, person_id: A, content: lock(JPEG, RECIPE_PHOTO) } };
  for (const [table, rows] of Object.entries(all)) {
    const list = [rows].flat() as object[];
    const names = Object.keys(list[0]!).join(", ");
    await state.db.query(`insert into public.${table} (${names}) select ${names} from jsonb_populate_recordset(null::public.${table}, $1)`, [JSON.stringify(list)]);
  }
  await state.db.query("update public.profiles set picture = $1, picture_content = $2 where person_id = $3", [PICTURE, lock(JPEG, PICTURE), A]);
}

/** Alles, was A gehört, Zeile für Zeile. Die Mitglieder der Gruppe zählen dazu, denn A leitet sie. */
async function belongings() {
  const found: Record<string, unknown> = {};
  for (const table of Object.keys(TABLES)) {
    const owned = table === "friendships" ? `person_a = '${A}'` : table === "groups" ? `id = '${GROUP}'` : table === "group_members" ? `group_id = '${GROUP}'` : table === "challenges" ? `id = '${CHALLENGE}'` : `person_id = '${A}'`;
    found[table] = (await state.db.query(`select to_jsonb(t) as row from public.${table} t where ${owned} order by t::text`)).rows;
  }
  return found;
}
/** Was bei anderen steht. Dorthin könnte eine Aktion fremde Werte kopieren. */
async function elsewhere() {
  const texts: string[] = [];
  for (const table of Object.keys(TABLES)) {
    if (["friendships", "groups", "group_members", "challenges"].includes(table)) continue;
    texts.push(JSON.stringify((await state.db.query(`select to_jsonb(t) as row from public.${table} t where person_id <> '${A}'`)).rows));
  }
  return texts.join();
}

/** Ruft auf und macht aus jeder Antwort Text, auch aus Antworten von Adressen, Bildern und Weiterleitungen. */
async function answerOf(run: () => unknown): Promise<string> {
  try {
    const answer = await run();
    if (answer instanceof Response) return `${answer.status} ${Buffer.from(await answer.arrayBuffer()).toString("utf8")}`;
    return answer instanceof Map ? JSON.stringify([...answer]) : JSON.stringify(answer) ?? "";
  } catch (error) {
    return `Fehler ${(error as { digest?: string }).digest ?? (error as Error).message}`;
  }
}

const form = (values: Record<string, string | Blob>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};
const entry = { id: ENTRY, local: `${TODAY}T09:00`, before: null, timeZone: ZONE, mood: 1, energy: null, stress: null, caffeine: "", alcohol: "", breathing: "", meditation: "", note: "Übernommen", custom: {} };
const workout = { id: WORKOUT, startedAt: `${TODAY}T06:00:00Z`, timeZone: ZONE, seconds: 60, name: "Übernommen", program: "gym", goal: "build", kcal: null, sets: [{ exercise: "bankdruecken", set: 1, reps: 1, weight: 1 }] };
const plan = { id: PLAN, name: "Übernommen", days: [{ name: "Tag 1", items: [{ exercise: "bankdruecken", sets: 1, from: 1, to: 2, rest: 60 }] }] };
const food = { id: FOOD, code: "", name: "Übernommen", brand: "", unit: "g", kcal: "1", fat: "", saturatedFat: "", carbohydrates: "", sugars: "", fiber: "", protein: "", salt: "" };

/** Entfernt den Kaffee aus dem Eintrag von A. */
const amount = { id: NEW, day: TODAY, at: `${TODAY}T09:00:00Z`, timeZone: ZONE, kind: "amount", target: ENTRY, what: "caffeine_mg", amount: "" };

type Attack = { args: unknown[]; /** Beim Besitzer selbst bewirkt der Aufruf nichts, das ist so gewollt. */ harmless?: true; /** Das darf diese Person. */ allowed?: string[] };
/** Zu jeder Datei mit Aktionen, was der Angriff schickt. Ein Text statt eines Angriffs nennt den Grund, warum es hier nichts anzugreifen gibt. */
const ATTACKS: Record<string, Record<string, Attack | string>> = {
  "challenges/aktionen.ts": {
    startChallenge: { args: [CHALLENGE, { group: GROUP, kind: "race", metric: "steps", days: 7, goal: 1 }], harmless: true },
    joinChallenge: { args: [CHALLENGE, false, "steps"] },
    deleteChallenge: { args: [CHALLENGE] },
  },
  "teilen/aktionen.ts": {
    shareItem: { args: [NEW, GROUP, "plan", PLAN] },
    takeItem: { args: [ITEM_SHARED] },
    withdrawItem: { args: [ITEM_SHARED] },
  },
  "ernaehrung/aktionen.ts": {
    lookUp: { args: [CODE] },
    searchBrands: "Fragt nur Open Food Facts.",
    createFood: { args: [food], harmless: true },
    changeFood: { args: [food] },
    deleteFood: { args: [FOOD] },
  },
  "ernaehrung/protokoll-aktionen.ts": {
    logFood: { args: [NEW, FOOD, "100", ZONE] },
    logFound: { args: [NEW, "log", LOG, "100", ZONE, undefined, "breakfast"] },
    logWater: { args: [LOG, "250", ZONE], harmless: true },
    changeAmount: { args: [LOG, "999"] },
    deleteLog: { args: [LOG] },
    saveGoals: { args: [{ kcal: "1234" }] },
  },
  "ernaehrung/rezept-aktionen.ts": {
    saveRecipe: { args: [{ id: RECIPE, name: "Übernommen", portions: "1", items: [{ id: ITEM, amount: "1" }] }] },
    deleteRecipe: { args: [RECIPE] },
    logRecipe: { args: [NEW, RECIPE, "1", ZONE] },
    deleteRecipeLog: { args: [RECIPE_LOG] },
    addShopping: { args: [SHOPPING, "Übernommen"], harmless: true },
    shopRecipe: { args: [NEW, RECIPE, "1"] },
    setShoppingDone: { args: [SHOPPING, true] },
    clearDone: { args: [], harmless: true },
  },
  "ernaehrung/rezeptfoto-aktionen.ts": {
    saveRecipePhoto: { args: [form({ recipe: RECIPE, photo: new Blob([new Uint8Array(jpeg())], { type: "image/jpeg" }) })] },
    removeRecipePhoto: { args: [RECIPE_PHOTO] },
  },
  "freunde/aktionen.ts": {
    saveUsername: { args: ["person_a"], harmless: true },
    savePicture: "Schickt keine Kennung, der Server wählt sie.",
    removePicture: { args: [] },
    searchPeople: { args: ["person_a"], harmless: true },
    askFriend: { args: [profile(A)], harmless: true, allowed: [D] },
    answerFriend: { args: [profile(A), true], harmless: true },
    removeFriend: { args: [profile(A)], harmless: true, allowed: [B, C, E] },
    withdrawRequest: { args: [profile(A)], harmless: true, allowed: [B, C, E] },
  },
  "freunde/gruppen-aktionen.ts": {
    createGroup: { args: [GROUP, "Übernommen", ["steps"]], harmless: true },
    inviteFriend: { args: [GROUP, profile(E)], allowed: [] },
    answerInvite: { args: [GROUP, true, ["steps"]], harmless: true, allowed: [C] },
    leaveGroup: { args: [GROUP], allowed: [B, C] },
    removeMember: { args: [GROUP, profile(B)], allowed: [B] },
    withdrawInvite: { args: [GROUP, profile(C)], allowed: [C] },
    renameGroup: { args: [GROUP, "Übernommen"] },
  },
  "garmin/aktionen.ts": {
    connectGarmin: "Nennt keine Person, der Server nimmt die angemeldete. Siehe garmin-verbinden.test.ts.",
    disconnectGarmin: { args: [] },
  },
  "gewohnheiten/aktionen.ts": {
    saveHabit: { args: [{ id: HABIT, name: "Übernommen", symbol: "check", goal: 1 }, true] },
    setCheck: { args: [{ habitId: HABIT, day: TODAY, done: true, timeZone: ZONE }] },
    checkTraining: { args: [TODAY, ZONE], harmless: true },
    setArchived: { args: [HABIT, true] },
    deleteHabit: { args: [HABIT] },
  },
  "heute/startseite-aktion.ts": { saveHome: { args: [["food"]] } },
  "konto/aktionen.ts": { signIn: "Anmeldung, prüft Supabase.", signOut: "Beendet nur die eigene Sitzung." },
  "konto/daten-aktionen.ts": { deleteData: "Verlangt das eigene Passwort und nennt keine Kennung.", deleteAccount: "Verlangt das eigene Passwort und nennt keine Kennung." },
  "konto/schluessel-aktionen.ts": {
    createKey: { args: [] },
    revokeKey: { args: [form({ key: SEND_HASH })] },
    createReadKey: { args: [] },
    revokeReadKey: { args: [form({ key: READ_HASH })] },
  },
  "konto/uhr-aktion.ts": { saveWatch: { args: ["garmin"] } },
  "konto/zugang-aktionen.ts": {
    register: "Ohne Anmeldung, siehe zugang-aktionen.test.ts.",
    giveConsent: "Gilt immer der eigenen Person.",
    createInvite: { args: [], harmless: true },
    revokeInvite: { args: [form({ hash: INVITE_HASH })] },
  },
  "mitteilungen/aktionen.ts": {
    turnOn: { args: [{ endpoint: DEVICE, time: "05:00", timeZone: "America/New_York" }] },
    saveTime: { args: [{ time: "05:00", timeZone: ZONE }] },
    turnOff: { args: [{ endpoint: DEVICE }] },
    sendTest: { args: [{ endpoint: DEVICE }], harmless: true },
  },
  "tagebuch/aktionen.ts": {
    record: { args: [A, amount] },
    saveExercise: { args: [A, { ...entry, id: NEW, mood: null, breathing: "5" }] },
    addField: { args: [{ id: FIELD, name: "Übernommen", type: "boolean" }], harmless: true },
    removeField: { args: [FIELD] },
  },
  "training/aktionen.ts": {
    saveWorkout: { args: [A, { ...workout, id: NEW }] },
    deleteWorkout: { args: [WORKOUT] },
    savePlan: { args: [plan] },
    deletePlan: { args: [PLAN] },
    addExercise: { args: [{ key: EXERCISE, name: "Übernommen" }], harmless: true },
    renameExercise: { args: [{ key: EXERCISE, name: "Übernommen" }] },
    hideExercise: { args: [EXERCISE, true] },
    adoptPlan: { args: [{ plan, goals: { goal: "lose", steps: 1000, runs: 1, runMinutes: 10 }, food: { kcal: "1234", protein: "1", fat: "1", carbohydrates: "1" } }] },
  },
};

const load = (file: string) => import(/* @vite-ignore */ `../../${file}`) as Promise<Record<string, (...args: unknown[]) => unknown>>;
const get = (path: string) => new Request(`http://localhost${path}`);
/** Mit gefälschtem Absender: Die Angreiferin behauptet, die Seite von A offen zu haben. */
const write = (method: string, body: BodyInit, person = A) => new Request(`http://localhost/x?tag=${TODAY}`, { method, body: method === "DELETE" ? undefined : body, headers: { "x-person": person } });
const at = (value: string) => ({ params: Promise.resolve({ id: value }) });

/** Alles, womit Seiten und Adressen lesen. Beim Besitzer muss jedes davon sein Geheimnis zeigen. */
const READS: Record<string, () => unknown> = {
  "Tagebuch, Eintrag": async () => (await load("tagebuch/daten.ts")).getEntry!(ENTRY),
  "Tagebuch, Liste": async () => (await load("tagebuch/daten.ts")).getDays!(),
  "Tagebuch, Tag": async () => (await load("tagebuch/daten.ts")).getDay!(TODAY),
  "Tagebuch, eigene Felder": async () => (await load("tagebuch/daten.ts")).getFields!(),
  "Ernährung, Produkt": async () => (await load("ernaehrung/daten.ts")).getFood!(FOOD),
  "Ernährung, Produkte": async () => (await load("ernaehrung/daten.ts")).getFoods!(),
  "Ernährung, Barcode": async () => (await load("ernaehrung/daten.ts")).getFoodByCode!(CODE),
  "Ernährung, Tag": async () => (await load("ernaehrung/protokoll-daten.ts")).getLog!(TODAY),
  "Ernährung, Eintrag": async () => (await load("ernaehrung/protokoll-daten.ts")).getLogged!(LOG),
  "Ernährung, zuletzt gegessen": async () => (await load("ernaehrung/protokoll-daten.ts")).getRecent!(),
  "Rezept": async () => (await load("ernaehrung/rezept-daten.ts")).getRecipe!(RECIPE),
  "Rezepte": async () => (await load("ernaehrung/rezept-daten.ts")).getRecipes!(),
  "Rezeptfoto": async () => (await load("app/eintragen/ernaehrung/fotos/[id]/route.ts")).GET!(get("/x"), at(RECIPE_PHOTO)),
  "Einkaufsliste": async () => (await load("ernaehrung/rezept-daten.ts")).getShopping!(),
  "Challenges": async () => ((await answerOf((await load("challenges/daten.ts")).getChallenges!)).includes('"value"') ? SECRET : "nichts"),
  "Gewohnheiten": async () => (await load("gewohnheiten/daten.ts")).getHabits!(),
  "Trainings": async () => (await load("training/daten.ts")).getWorkouts!(),
  "Trainingspläne": async () => (await load("training/daten.ts")).getPlans!(),
  "Eigene Übungen": async () => (await load("training/daten.ts")).getOwnExercises!(),
  "Training, Körper von A": async () => ((await (await load("training/daten.ts")).getBody!(A)) ? SECRET : "nichts"),
  "Training, Gewicht von A": async () => (((await (await load("training/daten.ts")).getWeights!(A)) as unknown[] | null)?.length ? SECRET : "nichts"),
  "Gewicht": async () => (await load("app/trends/gewicht/daten/route.ts")).GET!(get("/trends/gewicht/daten")),
  "Gewicht, Foto": async () => (await load("app/trends/gewicht/fotos/[id]/route.ts")).GET!(get("/x"), at(PHOTO)),
  "Daten herunterladen": async () => (await load("app/konto/export/route.ts")).GET!(),
};

const ROLES = [["Fremde Person", D], ["Freund ohne Gruppe", E], ["Eingeladene Person", C], ["Mitglied der Gruppe", B], ["Ohne Anmeldung", ""]] as const;

beforeAll(async () => {
  vi.stubEnv("FOTO_SCHLUESSEL", Buffer.alloc(32, 7).toString("base64"));
  vi.stubGlobal("fetch", async () => { throw new Error("Im Test gibt es kein Internet"); });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T10:00:00Z`) });
  state.db = await createDatabase();
});
afterAll(async () => {
  await state.db.close();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
beforeEach(async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await reset();
});
afterEach(() => vi.restoreAllMocks());

test("jede Aktion der App und jede Tabelle ist im Angriff dabei", async () => {
  const files = execFileSync("git", ["grep", "-l", "--untracked", '^"use server"', "--", "*.ts", "*.tsx"], { encoding: "utf8" }).trim().split("\n").filter((file) => !file.startsWith("tests/"));
  expect(Object.keys(ATTACKS).sort()).toEqual(files.sort());
  for (const file of files) expect(Object.keys(await load(file)).sort(), file).toEqual(Object.keys(ATTACKS[file]!).sort());
  const { rows } = await state.db.query<{ name: string }>("select tablename as name from pg_tables where schemaname = 'public' order by 1");
  expect(rows.map(({ name }) => name).filter((name) => !(name in TABLES))).toEqual([]);
  for (const [table, found] of Object.entries(await belongings())) expect(found, table).not.toEqual([]);
});

const attacks = Object.entries(ATTACKS).flatMap(([file, actions]) => Object.entries(actions).flatMap(([name, attack]) => (typeof attack === "string" ? [] : [{ file, name, ...attack }])));

test("Gegenprobe: Bei A selbst wirken dieselben Aufrufe", async () => {
  const blunt: string[] = [];
  for (const { file, name, args, harmless } of attacks) {
    if (harmless) continue;
    await reset();
    state.person = A;
    const before = await belongings();
    const answer = await answerOf(async () => (await load(file))[name]!(...args));
    if (!answer.includes(SECRET) && JSON.stringify(await belongings()) === JSON.stringify(before)) blunt.push(`${name}: ${answer}`);
  }
  expect(blunt).toEqual([]);
  await reset();
  for (const [name, read] of Object.entries(READS)) expect(await answerOf(read), name).toContain(SECRET);
});

test.each(ROLES)("%s kommt mit keiner Aktion an Daten von A", async (_, person) => {
  state.person = person;
  const before = await belongings();
  for (const { file, name, args, allowed } of attacks) {
    if (allowed?.includes(person)) continue;
    const answer = await answerOf(async () => (await load(file))[name]!(...args));
    expect(answer, name).not.toContain(SECRET);
    if (person === D || person === E || person === "") expect(answer, name).not.toContain(GROUP_NAME);
    expect(answer, name).not.toContain("Mitteilung an");
    expect(await belongings(), name).toEqual(before);
  }
  expect(await elsewhere()).not.toContain(SECRET);
});

test.each(ROLES)("%s liest über keine Seite und keine Adresse Daten von A", async (_, person) => {
  state.person = person;
  for (const [name, read] of Object.entries(READS)) expect(await answerOf(read), name).not.toContain(SECRET);
});

const OTHER_JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1]);
/** Alle Wege, auf denen der Tracker schreibt. Die Werte sind gültig, sonst hielte schon die Eingabeprüfung den Angriff auf. */
const TRACKER_WRITES: Record<string, (claimed: string) => Promise<unknown>> = {
  "Messung ändern": async (claimed) => (await load("app/trends/gewicht/daten/route.ts")).PUT!(write("PUT", JSON.stringify({ entry: { date: TODAY, weight: 50 }, was: TODAY }), claimed)),
  "Profil ändern": async (claimed) => (await load("app/trends/gewicht/daten/route.ts")).PATCH!(write("PATCH", JSON.stringify({ height: 150, age: 60, goal: 50, auto: false }), claimed)),
  "Messung löschen": async (claimed) => (await load("app/trends/gewicht/daten/route.ts")).DELETE!(write("DELETE", "", claimed)),
};

test("Gegenprobe: Bei A selbst schreiben die Adressen des Trackers", async () => {
  state.person = A;
  for (const [name, run] of Object.entries(TRACKER_WRITES)) {
    await reset();
    const before = await belongings();
    const answer = await answerOf(() => run(A));
    expect(await belongings(), `${name}: ${answer}`).not.toEqual(before);
  }
});

test.each(ROLES)("%s ändert über die Adressen des Trackers nichts bei A", async (_, person) => {
  state.person = person;
  const before = await belongings();
  const photos = await load("app/trends/gewicht/fotos/[id]/route.ts");
  const writes = { ...TRACKER_WRITES, "Foto ersetzen": async (claimed: string) => photos.PUT!(write("PUT", OTHER_JPEG, claimed), at(PHOTO)) };
  // Einmal mit der Kennung von A und einmal mit der eigenen, damit nicht schon der Vergleich der Kennungen alles aufhält.
  for (const claimed of [A, person]) {
    for (const [name, run] of Object.entries(writes)) {
      expect(await answerOf(() => run(claimed)), name).not.toContain(SECRET);
      expect(await belongings(), name).toEqual(before);
    }
  }
});

test("wer als Besitzer sich selbst nennt, aber die Kennung von A schickt, überschreibt nichts", async () => {
  const { saveWorkout } = await load("training/aktionen.ts");
  const { record, saveExercise } = await load("tagebuch/aktionen.ts");
  const before = await belongings();
  for (const person of [B, C, D, E]) {
    state.person = person;
    expect(await saveWorkout!(person, workout)).toHaveProperty("error");
    await record!(person, amount);
    expect(await belongings()).toEqual(before);
    // Sagt hier „erledigt“, weil der Timer jede vergebene Kennung für ein zweites Senden hält. Geschrieben wird trotzdem nichts.
    await saveExercise!(person, { ...entry, mood: null, note: "", breathing: "5" });
    expect(await belongings()).toEqual(before);
  }
});

test("das Profilbild sehen Freunde, Fremde und Abgemeldete nicht", async () => {
  const { GET } = await load("app/konto/profil/bild/[id]/route.ts");
  const seenBy = (person: string) => {
    state.person = person;
    return answerOf(() => GET!(get("/x"), at(PICTURE)));
  };
  for (const person of [A, B, C, E]) expect(await seenBy(person), person).toContain(SECRET);
  for (const person of [D, ""]) expect(await seenBy(person), person || "abgemeldet").not.toContain(SECRET);
});

test("Geteiltes sehen und übernehmen nur Beigetretene, und nach dem Austritt ist Schluss", async () => {
  const { getShared } = await load("teilen/daten.ts");
  const { takeItem } = await load("teilen/aktionen.ts");
  const copies = async (person: string) => (await state.db.query("select from public.training_plans where person_id = $1", [person])).rows.length;
  for (const person of [C, D, E, ""]) {
    state.person = person;
    expect(await answerOf(getShared!), person).not.toContain(SHARED_NAME);
    await answerOf(() => takeItem!(ITEM_SHARED));
    if (person) expect(await copies(person), person).toBe(0);
  }
  state.person = B;
  expect(await answerOf(getShared!)).toContain(SHARED_NAME);
  expect(await takeItem!(ITEM_SHARED)).toHaveProperty("said");
  expect(await copies(B)).toBe(1);
  await answerOf(async () => (await load("freunde/gruppen-aktionen.ts")).leaveGroup!(GROUP));
  expect(await answerOf(getShared!)).not.toContain(SHARED_NAME);
  expect(await copies(B)).toBe(1); // Die eigene Kopie bleibt.
});

test("Werte der Gruppe sehen nur Beigetretene, und nur vereinbarte", async () => {
  const { getGroupValues } = await load("freigaben/gruppenwerte.ts");
  const seenBy = (person: string) => {
    state.person = person;
    return getGroupValues!(GROUP) as Promise<Record<string, unknown>[] | null>;
  };
  for (const person of [C, D, E]) expect(await seenBy(person), person).toBeNull();
  const shared = (await seenBy(B))!;
  expect(shared.map(({ id: who }) => who).sort()).toEqual([profile(A), profile(B)]);
  for (const values of shared) expect(Object.keys(values).sort()).toEqual(["id", "steps"]);

  // Nach dem Entfernen ist sofort Schluss, auch für jemanden mit offener Seite.
  state.person = A;
  await (await load("freunde/gruppen-aktionen.ts")).removeMember!(GROUP, profile(B));
  expect(await seenBy(B)).toBeNull();
});

test("wer die Freundschaft beendet, sieht danach weder Bild noch Namen in der Gruppe eines anderen", async () => {
  const { getCircle } = await load("freunde/daten.ts");
  state.person = E;
  expect(await answerOf(getCircle!)).toContain("person_a");
  await (await load("freunde/aktionen.ts")).removeFriend!(profile(A));
  expect(await answerOf(getCircle!)).not.toContain("person_a");
  expect(await answerOf(getCircle!)).not.toContain(GROUP_NAME);
  const { GET } = await load("app/konto/profil/bild/[id]/route.ts");
  expect(await answerOf(() => GET!(get("/x"), at(PICTURE)))).not.toContain(SECRET);
});
