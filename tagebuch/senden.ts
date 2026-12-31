import type { Recorded } from "./aktionen";
import type { Input } from "./eingabe";

/** Antwort des Servers oder warum es keine gibt. „outdated“: Seit dem Öffnen der App kam eine neue Fassung online, die diese hier nicht mehr versteht. */
export type Answer = Recorded | "offline" | "signedOut" | "outdated";
/** `savedAt` ist die Uhr des Servers, null heißt noch nicht gespeichert. */
type Queued = { input: Input; savedAt: number | null };
export type Snapshot = {
  owner: string | null;
  /** In der Reihenfolge des Tippens. Gespeichertes bleibt stehen, denn die Seite kann noch den Stand davor zeigen. */
  inputs: Queued[];
  /** Es ist an der Zeit, „Noch nicht gespeichert“ zu zeigen. */
  late: boolean;
  /** Warum es gerade nicht weitergeht. Text ist die Meldung des Servers. */
  problem: "offline" | "signedOut" | "outdated" | (string & {}) | null;
  /** Eine Eingabe, die nie geht, und weshalb. Sie ist nicht mehr dabei. Die Meldung bleibt, bis sie jemand schließt. */
  rejected: string | null;
  /** Wann zuletzt etwas gespeichert wurde, nach der Uhr des Geräts. */
  last: number | null;
};

export const EMPTY: Snapshot = { owner: null, inputs: [], late: false, problem: null, rejected: null, last: null };
const SLOW = 3_000;
const OFFLINE_WAIT = 3_000;
const [SHORTEST_WAIT, LONGEST_WAIT] = [5_000, 60_000];
const KEPT = 100;

/** Beim Tippen zählt nur der letzte Stand. Alles andere ist eine eigene Eingabe. */
const slotOf = (input: Input) =>
  input.kind === "note" || input.kind === "total" ? `${input.day} ${input.kind}` : input.kind === "field" ? `${input.day} ${input.field}` : null;

const nameOf = (input: Input) =>
  input.kind === "rate" ? { mood: "Stimmung", energy: "Energie", stress: "Stress" }[input.scale]
  : input.kind === "note" ? "Notiz"
  : input.kind === "total" ? "Alkohol"
  : input.kind === "add" ? (input.drink ?? (input.what === "caffeine_mg" ? "Koffein" : "Alkohol"))
  : input.kind === "field" ? "Eigenes Feld"
  : "Änderung";

/**
 * Schickt Eingaben der Reihe nach und wartet, wenn es nicht geht. Alles steht nur im Arbeitsspeicher:
 * Wer die App schließt, verliert, was noch nicht gespeichert ist, dafür bleibt nichts auf dem Gerät liegen.
 */
export function createQueue(send: (owner: string, input: Input) => Promise<Answer>) {
  let now = EMPTY;
  let sending: Input | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const listeners = new Set<() => void>();
  const set = (values: Partial<Snapshot>) => {
    now = { ...now, ...values };
    for (const listener of listeners) listener();
  };
  const paused = () => now.problem === "signedOut" || now.problem === "outdated";

  async function run() {
    const next = now.inputs.find(({ savedAt }) => savedAt === null)?.input;
    if (sending || paused() || !next || !now.owner) return;
    clearTimeout(timer);
    sending = next;
    const slow = setTimeout(() => sending === next && set({ late: true }), SLOW);
    const answer = await send(now.owner, next);
    clearTimeout(slow);
    if (sending !== next) return; // Inzwischen ist jemand anderes angemeldet.
    sending = null;

    if (typeof answer === "string" || ("error" in answer && !answer.final)) {
      set({ late: true, problem: typeof answer === "string" ? answer : answer.error });
      if (paused()) return;
      const wait = answer === "offline" ? OFFLINE_WAIT : Math.min(LONGEST_WAIT, SHORTEST_WAIT * 2 ** failures++);
      timer = setTimeout(run, wait);
      return;
    }
    failures = 0;
    const calm = { late: false, problem: null };
    if ("done" in answer) {
      const inputs = now.inputs.map((one) => (one.input === next ? { ...one, savedAt: answer.savedAt } : one));
      // Nur Gespeichertes fällt irgendwann weg, die Seite kennt es dann längst.
      set({ ...calm, inputs: inputs.filter(({ savedAt }, index) => savedAt === null || index >= inputs.length - KEPT), last: Date.now() });
    }
    else set({ ...calm, inputs: answer.final === "all" ? [] : now.inputs.filter(({ input }) => input !== next), rejected: answer.final === "all" ? answer.error : `${nameOf(next)}: ${answer.error}` });
    void run();
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    snapshot: () => now,
    /** Das Tagebuch dieses Kontos ist offen. Was ein anderes getippt hat, verschwindet. */
    open(owner: string) {
      if (now.owner !== owner) {
        clearTimeout(timer);
        sending = null;
        failures = 0;
        set({ ...EMPTY, owner });
      }
      this.resume();
    },
    /** Jemand ist wieder angemeldet. Ob es dieselbe Person ist, prüft der Server bei jeder Eingabe. */
    resume() {
      if (now.problem === "signedOut") set({ problem: null });
      void run();
    },
    dismiss: () => set({ rejected: null }),
    add(input: Input) {
      const last = now.inputs.at(-1);
      const slot = slotOf(input);
      const replaces = last && last.savedAt === null && last.input !== sending && slot !== null && slotOf(last.input) === slot;
      set({ inputs: [...(replaces ? now.inputs.slice(0, -1) : now.inputs), { input, savedAt: null }] });
      // Läuft schon ein Abstand bis zum nächsten Versuch, bleibt es dabei. Sonst fragte jeder Tipp einen gestörten Server neu.
      if (!now.problem) void run();
    },
    /** Es könnte wieder gehen: Internet ist da, die App ist wieder vorn, oder jemand tippt auf „Noch einmal versuchen“. */
    wake: () => void run(),
  };
}
