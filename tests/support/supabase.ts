import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migrations = new URL("../../supabase/migrations/", import.meta.url);

// Die Data API liefert ein Datum als Text „2026-12-22“, nicht als Zeitpunkt, und `numeric` als Zahl. 1082 und 1700 sind ihre Kennungen in Postgres.
const parsers = { 1082: (day: string) => day, 1700: Number };

/** Die erfundenen Personen a bis e, so heißen sie in fast allen Tests. */
const PEOPLE = ["a", "b", "c", "d", "e"].map((end) => `00000000-0000-4000-8000-00000000000${end}`);

/** Legt fehlende Konten an, die E-Mail ist das Ende der Kennung: a@example.test. Ohne Konto nimmt die Datenbank für niemanden etwas an. */
export const addAccounts = (db: PGlite, people: string[]) =>
  db.query("insert into auth.users (id, email) select id, ltrim(right(id::text, 12), '0') || '@example.test' from unnest($1::uuid[]) id on conflict (id) do nothing", [people]);

/** Trägt wie im SQL Editor ein, dass diese Konten einladen dürfen. */
export const allowInvites = (db: PGlite, people: string[]) =>
  db.query(`update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"einladen": true}' where id = any ($1::uuid[])`, [people]);

/** Echtes Postgres im Arbeitsspeicher, mit denselben Rollen und Vorgaben wie bei Supabase. In Einzeltests eine Kopie aus vorlage.ts mit Konten für PEOPLE. */
export async function createDatabase() {
  const template = process.env.TESTDATENBANK;
  if (template) {
    const copy = await PGlite.create({ parsers, loadDataDir: new Blob([readFileSync(template)]) });
    await addAccounts(copy, PEOPLE);
    return copy;
  }
  const db = new PGlite({ parsers });
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create schema auth;
    grant usage on schema auth to anon, authenticated, service_role;
    -- Die Konten und was die Anmeldung sonst zu einer Person speichert, nur mit den Spalten, auf die es hier ankommt.
    -- Wie bei Supabase darf das keine der drei Rollen lesen, auch der Server nicht. Dort hängt ebenfalls nicht alles am Konto:
    -- refresh_tokens nur über die Sitzung, flow_state und audit_log_entries gar nicht.
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb);
    create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, identity_data jsonb not null);
    create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade);
    create table auth.refresh_tokens (id bigserial primary key, user_id varchar(255), session_id uuid references auth.sessions on delete cascade);
    create table auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade, relates_to text not null);
    create table auth.flow_state (id uuid primary key default gen_random_uuid(), user_id uuid, linking_target_id uuid);
    create table auth.audit_log_entries (id uuid primary key default gen_random_uuid(), payload json);
    alter table auth.users enable row level security; -- ohne eine einzige Regel, bei den anderen auch
    alter table auth.identities enable row level security;
    alter table auth.sessions enable row level security;
    alter table auth.refresh_tokens enable row level security;
    alter table auth.one_time_tokens enable row level security;
    alter table auth.flow_state enable row level security;
    alter table auth.audit_log_entries enable row level security;
    create function auth.jwt() returns jsonb language sql stable
      return nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    create function auth.uid() returns uuid language sql stable
      return (auth.jwt() ->> 'sub')::uuid;
  `);
  for (const file of readdirSync(migrations).sort()) await db.exec(readFileSync(new URL(file, migrations), "utf8"));
  return db;
}

/** Führt eine Abfrage so aus, wie Supabase es mit den Angaben aus einem Anmeldetoken tut. */
export function queryAs(db: PGlite, role: "anon" | "authenticated" | "service_role", claims: object | null, sql: string, params: unknown[] = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [claims ? JSON.stringify(claims) : ""]);
    await tx.exec(`set local role ${role}`);
    return tx.query(sql, params);
  });
}

/** Führt eine Anfrage an die Data API mit den Rechten einer angemeldeten Person aus. Kann nur, was die App benutzt. Wie bei Supabase kommen nie mehr als 1000 Zeilen auf einmal. */
export async function restAs(db: PGlite, claims: object, method: string, url: URL, body: Record<string, unknown> | Record<string, unknown>[]) {
  const name = (text: string) => {
    if (!/^[a-z_]+$/.test(text)) throw new Error(`Im Nachbau nicht vorgesehen: ${text}`);
    return text;
  };
  const failed = (error: { code?: string; message: string }) => ({ status: 403, data: { code: error.code, message: error.message } });
  const params: unknown[] = [];
  const place = (value: unknown) => `$${params.push(value)}`;
  const call = url.pathname.match(/^\/rest\/v1\/rpc\/(.+)$/)?.[1];
  if (call) {
    // Wie bei Supabase: Die Angaben im Text der Anfrage sind benannte Argumente.
    const args = Object.entries(body).map(([key, value]) => `${name(key)} => ${place(value)}`).join(", ");
    const run = queryAs(db, "authenticated", claims, `select public.${name(call)}(${args}) as result`, params);
    return run.then(({ rows }) => ({ status: 200, data: (rows[0] as { result: unknown }).result }), failed);
  }
  const table = `public.${name(url.pathname.replace("/rest/v1/", ""))}`;
  const { select, order, limit, offset } = Object.fromEntries(url.searchParams);
  // Ein Zeitraum nennt dieselbe Spalte zweimal, mit gte und lte. `columns` schickt supabase-js beim Anlegen mehrerer Zeilen.
  const filters = [...url.searchParams].filter(([key]) => !["select", "order", "limit", "offset", "columns"].includes(key));
  const columns = () => (select ?? "").split(",").map(name).join(", ");
  const rows = Array.isArray(body) ? body : [body];
  const assignments = method === "PATCH" ? Object.entries(rows[0]!).map(([key, value]) => `${name(key)} = ${place(value)}`).join(", ") : "";
  const conditions = filters.map(([key, value]) => {
    const list = value.match(/^in\.\((.+)\)$/)?.[1];
    if (list) return `${name(key)} in (${list.split(",").map(place).join(", ")})`;
    const range = value.match(/^([gl])te\.(.+)$/);
    if (range) return `${name(key)} ${range[1] === "g" ? ">=" : "<="} ${place(range[2])}`;
    if (value.startsWith("neq.")) return `${name(key)} <> ${place(value.slice(4))}`;
    if (value === "not.is.null") return `${name(key)} is not null`;
    return value === "is.null" ? `${name(key)} is null` : `${name(key)} = ${place(value.replace(/^eq\./, ""))}`;
  });
  const where = conditions.length ? `where ${conditions.join(" and ")}` : "";
  const direction = (part: string) => `${name(part.replace(/\.(asc|desc)$/, ""))} ${part.endsWith(".desc") ? "desc" : "asc"}`;
  const sorted = order ? `order by ${order.split(",").map(direction).join(", ")}` : "";
  const sql: Record<string, () => string> = {
    GET: () => `select ${columns()} from ${table} ${where} ${sorted} limit ${place(Math.min(Number(limit ?? 1000), 1000))} ${offset ? `offset ${place(offset)}` : ""}`,
    PATCH: () => `update ${table} set ${assignments} ${where} returning ${columns()}`,
    DELETE: () => `delete from ${table} ${where} returning ${columns()}`,
    // Mehrere Zeilen in einer Anweisung: Scheitert eine, wird keine gespeichert. Alle nennen dieselben Spalten.
    POST: () => `insert into ${table} (${Object.keys(rows[0]!).map(name).join(", ")}) values ${rows.map((row) => `(${Object.values(row).map(place).join(", ")})`).join(", ")}`,
  };
  try {
    const result = await queryAs(db, "authenticated", claims, sql[method]!(), params);
    return { status: method === "POST" ? 201 : 200, data: result.rows };
  } catch (error) {
    return failed(error as Error);
  }
}

/** Liest und schreibt ganze Tabellen wie die Data API von Supabase, höchstens 1000 Zeilen auf einmal. Dazu die Liste der Konten. */
export function tableFetch(db: PGlite, secretKey: string, users: object[]): typeof fetch {
  return async (input, init) => {
    const { pathname, searchParams } = new URL(String(input));
    const headers = new Headers(init?.headers);
    if (headers.get("apikey") !== secretKey || headers.has("authorization")) return new Response(null, { status: 401 });
    if (!init?.signal) throw new Error("Aufruf ohne Zeitlimit");
    if (pathname === "/auth/v1/admin/users") return Response.json({ users });
    const table = pathname.match(/^\/rest\/v1\/([a-z_]+)$/)?.[1];
    if (!table) return new Response(null, { status: 404 });
    return db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      if (init.method === "POST") {
        if (!headers.get("prefer")?.includes("resolution=ignore-duplicates")) throw new Error("Würde vorhandene Zeilen überschreiben");
        // Wie bei Supabase zählt nur der Hauptschlüssel als „schon da“. Alles andere Doppelte ist ein Fehler.
        const { rows: [key] } = await tx.query<{ columns: string }>("select string_agg(quote_ident(a.attname), ', ') as columns from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = $1::regclass and i.indisprimary", [`public.${table}`]);
        await tx.query(`insert into public.${table} select * from jsonb_populate_recordset(null::public.${table}, $1::jsonb) on conflict (${key!.columns}) do nothing`, [init.body]);
        return new Response(null, { status: 201 });
      }
      const [limit, offset] = [Math.min(Number(searchParams.get("limit") ?? 1000), 1000), Number(searchParams.get("offset") ?? 0)];
      const order = searchParams.get("order");
      const { rows } = await tx.query<{ row: object }>(`select to_jsonb(t) as row from public.${table} t ${order ? `order by ${order}` : ""} limit $1 offset $2`, [limit, offset]);
      const total = (await tx.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0]!.n;
      const range = rows.length ? `${offset}-${offset + rows.length - 1}` : "*";
      return Response.json(rows.map(({ row }) => row), { headers: { "content-range": `${range}/${total}` } });
    }).catch((error) => {
      // Schon vorhanden, oder das Konto fehlt.
      if (error.code !== "23505" && error.code !== "23503") throw error;
      return Response.json({ code: error.code }, { status: 409 });
    });
  };
}

/** Nimmt Aufrufe des Servers wie Supabase entgegen: POST /rest/v1/rpc/<Funktion>, Tageswerte mit Überschreiben, die letzten Übertragungen, welche Tage da sind, wann Schlafphasen und Trainings begonnen haben und wonach schon gefragt wurde. */
export function supabaseFetch(db: PGlite, secretKey: string): typeof fetch {
  return async (input, init) => {
    const { pathname, searchParams } = new URL(String(input));
    const name = pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
    const reads = (init?.method ?? "GET") === "GET";
    const counts = pathname === "/rest/v1/sync_runs" && reads;
    const saved = pathname === "/rest/v1/daily_metrics" && reads;
    const phases = pathname === "/rest/v1/sleep_segments" && reads;
    const nights = pathname === "/rest/v1/sleep_segments" && init?.method === "POST";
    const asked = pathname === "/rest/v1/health_requests" && reads;
    const health = pathname === "/rest/v1/health_values" && (reads || init?.method === "POST");
    const trainings = pathname === "/rest/v1/workouts" && reads;
    if (!health && !trainings && !counts && !asked && !saved && !phases && !nights && ((!name && pathname !== "/rest/v1/daily_metrics") || init?.method !== "POST")) return new Response(null, { status: 404 });
    const headers = new Headers(init?.headers);
    // Die neuen Schlüssel (sb_secret_…) gehören laut Supabase nur in „apikey“.
    if (headers.get("apikey") !== secretKey || headers.has("authorization")) return new Response(null, { status: 401 });
    if (!init?.signal) throw new Error("Aufruf ohne Zeitlimit");
    if (counts) {
      const value = (key: string, operator: string) => searchParams.get(key)!.replace(`${operator}.`, "");
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select id from public.sync_runs where person_id = $1 and received_at >= $2 limit $3", [value("person_id", "eq"), value("received_at", "gte"), searchParams.get("limit")]);
        return Response.json(rows);
      });
    }
    if (trainings) {
      const [from, to] = searchParams.getAll("started_at").map((text) => text.replace(/^[gl]te\./, ""));
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select id, started_at, seconds from public.workouts where person_id = $1 and started_at between $2 and $3 order by started_at desc limit $4", [searchParams.get("person_id")!.replace("eq.", ""), from, to, searchParams.get("limit")]);
        return Response.json(rows);
      });
    }
    if (asked) {
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select metric, day::text, asked_at, answered_at, misses from public.health_requests where person_id = $1 order by asked_at desc limit $2", [searchParams.get("person_id")!.replace("eq.", ""), searchParams.get("limit")]);
        return Response.json(rows);
      });
    }
    if (health && reads) {
      const value = (key: string, operator: string) => searchParams.get(key)!.replace(`${operator}.`, "");
      const [from, to] = searchParams.getAll("day").map((text) => text.replace(/^[gl]te\./, ""));
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select metric, day::text from public.health_values where person_id = $1 and source = $2 and hour = $3 and metric = any($4) and day between $5 and $6 order by metric, day limit least($7::int, 1000) offset $8",
          [value("person_id", "eq"), value("source", "eq"), value("hour", "eq"), value("metric", "in").slice(1, -1).split(","), from, to, searchParams.get("limit"), searchParams.get("offset")]);
        return Response.json(rows);
      });
    }
    if (nights || health) {
      const table = nights ? "sleep_segments" : "health_values";
      if (!headers.get("prefer")?.includes("resolution=ignore-duplicates")) return new Response(null, { status: 409 });
      const [first] = JSON.parse(String(init!.body)) as object[];
      const columns = Object.keys(first!).join(", ");
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        await tx.query(`insert into public.${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::public.${table}, $1::jsonb) on conflict (${searchParams.get("on_conflict")}) do nothing`, [init!.body]);
        return new Response(null, { status: 201 });
      }).catch((error: Error) => Response.json({ message: error.message }, { status: 400 }));
    }
    if (phases && !searchParams.has("source")) {
      const [from, to] = searchParams.getAll("start_at").map((text) => text.replace(/^[gl]te\./, ""));
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select start_at from public.sleep_segments where person_id = $1 and start_at between $2 and $3 order by start_at limit $4 offset $5",
          [searchParams.get("person_id")!.replace("eq.", ""), from, to, searchParams.get("limit"), searchParams.get("offset")]);
        return Response.json(rows);
      });
    }
    if (phases) {
      const value = (key: string, operator: string) => searchParams.get(key)!.replace(`${operator}.`, "");
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select start_at from public.sleep_segments where person_id = $1 and source = $2 and start_at >= $3 limit 1000", [value("person_id", "eq"), value("source", "eq"), value("start_at", "gte")]);
        return Response.json(rows);
      });
    }
    if (saved) {
      const value = (key: string, operator: string) => searchParams.get(key)!.replace(`${operator}.`, "");
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        const { rows } = await tx.query("select day, metric, updated_at from public.daily_metrics where person_id = $1 and source = $2 and day >= $3", [value("person_id", "eq"), value("source", "eq"), value("day", "gte")]);
        return Response.json(rows);
      });
    }
    const refused = (error: Error) => Response.json({ message: error.message }, { status: 400 });
    if (!name) {
      if (!headers.get("prefer")?.includes("resolution=merge-duplicates")) return new Response(null, { status: 409 });
      const [first] = JSON.parse(String(init.body)) as object[];
      const columns = Object.keys(first!).join(", ");
      return db.transaction(async (tx) => {
        await tx.exec("set local role service_role");
        await tx.query(
          `insert into public.daily_metrics (${columns}) select ${columns} from jsonb_populate_recordset(null::public.daily_metrics, $1::jsonb)
           on conflict (${searchParams.get("on_conflict")}) do update set ${Object.keys(first!).map((column) => `${column} = excluded.${column}`).join(", ")}`,
          [init.body],
        );
        return new Response(null, { status: 201 });
      }).catch(refused);
    }
    const args = Object.entries(JSON.parse(String(init.body)) as Record<string, unknown>);
    const list = args.map(([key], index) => `${key} => $${index + 1}`).join(", ");
    const run = db.transaction(async (tx) => {
      await tx.exec("set local role service_role");
      const { rows } = await tx.query<{ result: unknown }>(`select public.${name}(${list}) as result`, args.map(([, value]) => value));
      return Response.json(rows[0]?.result ?? null);
    });
    // Lehnt die Datenbank ab, antwortet Supabase mit einem Fehlerstatus und dem Text der Datenbank.
    return run.catch(refused);
  };
}
