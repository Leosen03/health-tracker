import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Shared } from "../../teilen/geteilt";
import { createDatabase, queryAs } from "../support/supabase";

// Erfundene Personen und Werte. Die Datenbank ist echtes Postgres mit den Regeln aus den Migrationen.
const account = (letter: string) => `00000000-0000-4000-8000-00000000000${letter}`;
const [A, B, C, D] = [account("a"), account("b"), account("c"), account("d")];
const id = (end: string) => `00000000-0000-4000-8000-0000000000${end}`;
const [GROUP, PLAN, RECIPE, SHARE, OTHER] = [id("aa"), id("b1"), id("b2"), id("c1"), id("c2")];
const [MINE, UNUSED] = [`eigen-${id("e1")}-br-a-h`, `eigen-${id("e2")}-br-a-h`];
const days = [{ name: "Tag A", items: [{ exercise: "bankdruecken", sets: 3, from: 8, to: 12, rest: 90 }, { exercise: MINE, sets: 2, from: 10, to: 10, rest: 60 }] }];

let db: PGlite;
const call = async <T>(who: string | null, sql: string, params: unknown[] = []) =>
  ((await queryAs(db, "authenticated", who ? { sub: who, role: "authenticated", aal: "aal1" } : { role: "authenticated" }, `select ${sql} as answer`, params)).rows[0] as { answer: T }).answer;
const seen = (who: string | null) => call<Shared[]>(who, "public.my_shared_items()");
const share = (who: string | null, kind = "plan", source = kind === "plan" ? PLAN : RECIPE, share = SHARE, group = GROUP) => call<string>(who, "public.share_item($1, $2, $3, $4)", [share, group, kind, source]);
const take = (who: string | null, share = SHARE) => call<string>(who, "public.take_shared_item($1)", [share]);
const withdraw = (who: string | null, share = SHARE) => call<boolean>(who, "public.withdraw_shared_item($1)", [share]);
const rows = async (table: string, who: string) => (await db.query<Record<string, unknown>>(`select to_jsonb(t) - 'created_at' as row from public.${table} t where person_id = $1 order by 1`, [who])).rows.map(({ row }) => row as Record<string, unknown>);

beforeAll(async () => { db = await createDatabase(); });
afterAll(() => db.close());
beforeEach(async () => {
  await db.exec("truncate public.profiles, public.friendships, public.groups, public.group_members, public.challenges, public.challenge_people, public.shared_items, public.training_plans, public.training_exercises, public.recipes, public.recipe_items, public.recipe_photos");
  for (const who of [A, B, C, D]) await db.query("insert into public.profiles (person_id, id, username) values ($1, $2, $3)", [who, who.replace("4000", "4001"), who.at(-1)!.repeat(3)]);
  await db.query("insert into public.groups (id, name, metrics) values ($1, 'Lauftreff', '{steps}')", [GROUP]);
  // A leitet, B ist dabei, C nur eingeladen, D steht draußen.
  for (const [index, who] of [A, B, C].entries()) await db.query("insert into public.group_members (group_id, person_id, slot, joined_at) values ($1, $2, $3, $4)", [GROUP, who, index + 1, who === C ? null : `2026-01-0${index + 1}T10:00:00Z`]);
  await db.query("insert into public.training_plans (id, person_id, name, days) values ($1, $2, 'Push', $3)", [PLAN, B, JSON.stringify(days)]);
  await db.query("insert into public.training_exercises (person_id, key, name) values ($1, $2, 'Rampe'), ($1, $3, 'Geheim')", [B, MINE, UNUSED]);
  await db.query("insert into public.recipes (id, person_id, name, portions, meal, minutes, vegetarian) values ($1, $2, 'Eintopf', 4, 'dinner', 45, true)", [RECIPE, B]);
  await db.query("insert into public.recipe_items (recipe_id, id, person_id, position, name, amount, unit, kcal, protein) values ($1, $2, $4, 1, 'Wasser', 500, 'ml', null, null), ($1, $3, $4, 0, 'Linsen', 300.5, 'g', 330, 24.5)", [RECIPE, id("f1"), id("f2"), B]);
});

describe("teilen", () => {
  test("die Gruppe sieht den Plan, dazu nur die Namen der eigenen Übungen, die darin stehen", async () => {
    expect(await share(B)).toBe("shared");
    const [item] = await seen(A);
    expect(item).toEqual({
      id: SHARE, group: GROUP, group_name: "Lauftreff", kind: "plan", name: "Push", content: { days, names: { [MINE]: "Rampe" } }, shared_at: expect.any(String),
      by: { id: B.replace("4000", "4001"), username: "bbb", picture: null, me: false }, copy: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/), taken: false, may_delete: true,
    });
    expect((await seen(B))[0]).toMatchObject({ by: { me: true }, may_delete: true });
    for (const who of [C, D, null]) expect(await seen(who)).toEqual([]);
  });

  test("ein Rezept steht mit Zutaten und Nährwerten da, ohne die Kennungen dahinter", async () => {
    await share(B, "recipe");
    const text = JSON.stringify(await seen(A));
    expect((await seen(A))[0]!.content).toMatchObject({ portions: 4, items: [{ name: "Linsen", amount: 300.5, unit: "g", kcal: 330, protein: 24.5, fat: null }, { name: "Wasser", kcal: null }] });
    for (const hidden of [A, B, RECIPE, id("f1"), id("f2")]) expect(text).not.toContain(hidden);
  });

  test("spätere Änderungen am Original kommen erst mit dem nächsten Teilen an, und das ersetzt die alte Kopie", async () => {
    await share(B);
    await db.query("update public.training_plans set name = 'Neu' where id = $1", [PLAN]);
    expect((await seen(A)).map(({ name }) => name)).toEqual(["Push"]);
    expect(await share(B, "plan", PLAN, OTHER)).toBe("shared");
    expect((await seen(A)).map(({ id, name }) => [id, name])).toEqual([[OTHER, "Neu"]]);
    await db.query("delete from public.training_plans where id = $1", [PLAN]);
    expect(await seen(A)).toHaveLength(1);
  });

  test("doppeltes Senden teilt einmal, eine vergebene Kennung geht nicht", async () => {
    await share(B);
    expect(await share(B)).toBe("shared");
    expect(await seen(A)).toHaveLength(1);
    await expect(share(B, "recipe")).rejects.toThrow("Kennung vergeben");
  });

  test("Fremdes lässt sich nicht teilen, und Außenstehende teilen nichts", async () => {
    for (const kind of ["plan", "recipe"]) expect(await share(A, kind)).toBe("missing"); // Beides gehört B.
    for (const [kind, source] of [["plan", RECIPE], ["recipe", PLAN], ["note", PLAN], [null, PLAN]] as const) expect(await share(B, kind as string, source)).toBe("missing");
    for (const who of [C, D, null]) expect(await share(who)).toBe("gone");
    expect(await share(B, "plan", PLAN, SHARE, OTHER)).toBe("gone");
    expect(await seen(A)).toEqual([]);
  });

  test("höchstens 20 je Person und Gruppe, erneut teilen geht trotzdem", async () => {
    await db.query("insert into public.shared_items (id, group_id, person_id, kind, source, name, content) select gen_random_uuid(), $1, $2, 'plan', case n when 1 then $3 else gen_random_uuid() end, 'x', '{}' from generate_series(1, 20) n", [GROUP, B, PLAN]);
    expect(await share(B, "recipe")).toBe("full");
    expect(await share(B)).toBe("shared");
    expect(await seen(A)).toHaveLength(20);
  });
});

describe("übernehmen", () => {
  test("ein Plan wird zur eigenen Kopie, mit den Übungen, die man noch nicht hat", async () => {
    await share(B);
    const before = [await rows("training_plans", B), await rows("training_exercises", B)];
    expect(await take(A)).toBe("taken");
    const [{ copy, taken }] = await seen(A) as [Shared];
    expect(taken).toBe(true);
    expect(await rows("training_plans", A)).toEqual([{ id: copy, person_id: A, name: "Push", days }]);
    expect(await rows("training_exercises", A)).toEqual([{ person_id: A, key: MINE, name: "Rampe", hidden: false }]);
    await db.query("update public.training_plans set name = 'Meiner' where id = $1", [copy]);
    expect(await take(A)).toBe("taken"); // Noch einmal ändert nichts.
    expect(await rows("training_plans", A)).toMatchObject([{ name: "Meiner" }]);
    expect([await rows("training_plans", B), await rows("training_exercises", B)]).toEqual(before);
    expect((await seen(B))[0]!.taken).toBe(false); // Wer sie übernommen hat, erfährt niemand.
  });

  test("eine eigene Übung mit demselben Schlüssel behält ihren Namen", async () => {
    await db.query("insert into public.training_exercises (person_id, key, name) values ($1, $2, 'Mein Name')", [A, MINE]);
    await share(B);
    await take(A);
    expect(await rows("training_exercises", A)).toMatchObject([{ name: "Mein Name" }]);
  });

  test("mehr als 200 eigene Übungen entstehen auch so nicht", async () => {
    await share(B);
    await db.query("insert into public.training_exercises (person_id, key, name) select $1, 'eigen-' || gen_random_uuid() || '-br-a-h', 'x' from generate_series(1, 200)", [A]);
    expect(await take(A)).toBe("exercises");
    expect(await rows("training_plans", A)).toEqual([]);
    await db.query("update public.training_exercises set key = $2 where ctid = (select ctid from public.training_exercises where person_id = $1 limit 1)", [A, MINE]);
    expect(await take(A)).toBe("taken"); // Die Übung ist schon da, es bleiben 200.
  });

  test("ein Rezept kommt mit allen Zutaten in derselben Reihenfolge an", async () => {
    await share(B, "recipe");
    expect(await take(A)).toBe("taken");
    expect(await take(A)).toBe("taken");
    const [{ copy }] = await seen(A) as [Shared];
    expect(await rows("recipes", A)).toEqual([{ id: copy, person_id: A, name: "Eintopf", portions: 4, meal: "dinner", minutes: 45, vegetarian: true }]);
    const items = (await rows("recipe_items", A)).sort((a, b) => Number(a.position) - Number(b.position));
    expect(items).toMatchObject([{ recipe_id: copy, position: 0, name: "Linsen", amount: 300.5, kcal: 330, protein: 24.5, salt: null }, { position: 1, name: "Wasser", unit: "ml", kcal: null }]);
    expect(await rows("recipe_items", B)).toHaveLength(2);
  });

  test("gelöscht lässt sie sich wieder übernehmen, und mehr als 20 Pläne gehen nicht", async () => {
    await share(B);
    await take(A);
    await db.query("delete from public.training_plans where person_id = $1", [A]);
    expect((await seen(A))[0]!.taken).toBe(false);
    await db.query("insert into public.training_plans (id, person_id, name, days) select gen_random_uuid(), $1, 'x', $2 from generate_series(1, 20)", [A, JSON.stringify(days)]);
    expect(await take(A)).toBe("full");
    expect(await rows("training_plans", A)).toHaveLength(20);
  });

  test("Eingeladene, Fremde und niemand bekommen nichts", async () => {
    await share(B);
    for (const who of [C, D, null]) expect(await take(who)).toBe("gone");
    expect(await take(A, OTHER)).toBe("gone");
    for (const who of [C, D]) expect(await rows("training_plans", who)).toEqual([]);
  });
});

describe("zurückziehen", () => {
  test("wer geteilt hat, zieht zurück, übernommene Kopien bleiben", async () => {
    await share(B);
    await take(A);
    expect(await withdraw(B)).toBe(true);
    expect(await seen(A)).toEqual([]);
    expect(await rows("training_plans", A)).toHaveLength(1);
    expect(await withdraw(B)).toBe(false);
  });

  test("auch die Leitung kann es, andere nicht", async () => {
    await db.query("update public.group_members set joined_at = '2026-01-05T10:00:00Z' where person_id = $1", [C]);
    await share(B);
    expect((await seen(C))[0]!.may_delete).toBe(false);
    for (const who of [C, D, null]) expect(await withdraw(who)).toBe(false);
    expect(await withdraw(A)).toBe(true);
  });

  test("mit dem Austritt ist das eigene Geteilte weg, das der anderen bleibt", async () => {
    await share(B);
    await db.query("update public.training_plans set person_id = $1", [A]);
    await share(A, "plan", PLAN, OTHER);
    await call(B, "public.leave_group($1)", [GROUP]);
    expect((await seen(A)).map(({ id }) => id)).toEqual([OTHER]);
    expect(await seen(B)).toEqual([]);
  });
});

test("Herunterladen enthält nur, was man selbst geteilt hat", async () => {
  await share(B);
  const own = await call<{ shared_items: unknown[] }>(B, "public.export_my_data()");
  expect(own.shared_items).toEqual([{ id: SHARE, group: GROUP, group_name: "Lauftreff", kind: "plan", name: "Push", content: { days, names: { [MINE]: "Rampe" } }, shared_at: expect.any(String) }]);
  expect((await call<{ shared_items: unknown[] }>(A, "public.export_my_data()")).shared_items).toEqual([]);
});
