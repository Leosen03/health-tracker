import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Change, Input } from "./eingabe";
import { type Answer, createQueue } from "./senden";

// Erfundene Konten und Eingaben. Gesendet wird an eine Antwort, die der Test bestimmt.
const [A, B] = ["konto-a", "konto-b"];
let count = 0;
const input = (change: Change, day = "2026-01-15"): Input => ({ id: `id-${++count}`, day, at: `${day}T07:00:00.000Z`, timeZone: "Europe/Berlin", ...change }) as Input;
const rate = (value: number) => input({ kind: "rate", scale: "mood", value });
const note = (text: string, day?: string) => input({ kind: "note", text }, day);
const DONE: Answer = { done: true, savedAt: 1 };
const BROKEN: Answer = { error: "Störung" };

/** Eine Warteschlange, deren Antworten der Test einzeln gibt. */
function setup() {
  const sent: { owner: string; input: Input; answer: (answer: Answer) => Promise<void> }[] = [];
  const queue = createQueue((owner, one) => new Promise((resolve) => sent.push({ owner, input: one, answer: async (answer) => {
    resolve(answer);
    await vi.advanceTimersByTimeAsync(0);
  } })));
  queue.open(A);
  const waiting = () => queue.snapshot().inputs.filter(({ savedAt }) => savedAt === null).map(({ input }) => input);
  return { queue, sent, waiting };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("sendet nacheinander in der Reihenfolge des Tippens, mit dem Konto, in dem getippt wurde", async () => {
  const { queue, sent, waiting } = setup();
  const [first, second] = [rate(4), rate(3)];
  queue.add(first);
  queue.add(second);
  expect(sent.map(({ input }) => input)).toEqual([first]);
  expect(waiting()).toEqual([first, second]);
  await sent[0]!.answer({ done: true, savedAt: 100 });
  expect(sent.map(({ owner, input }) => [owner, input])).toEqual([[A, first], [A, second]]);
  await sent[1]!.answer({ done: true, savedAt: 200 });
  // Die Seite kennt sie vielleicht noch nicht, deshalb bleiben sie mit ihrer Zeit stehen.
  expect(queue.snapshot()).toMatchObject({ inputs: [{ input: first, savedAt: 100 }, { input: second, savedAt: 200 }], late: false, problem: null, last: Date.now() });
});

test("ohne Internet bleibt alles stehen und geht von selbst weiter, dieselbe Eingabe mit derselben Kennung", async () => {
  const { queue, sent, waiting } = setup();
  const [first, second] = [rate(4), note("x")];
  queue.add(first);
  queue.add(second);
  await sent[0]!.answer("offline");
  expect(queue.snapshot()).toMatchObject({ late: true, problem: "offline" });
  expect(waiting()).toEqual([first, second]);
  await vi.advanceTimersByTimeAsync(3_000);
  expect(sent[1]!.input).toBe(first);
  await sent[1]!.answer(DONE);
  await sent[2]!.answer(DONE);
  expect(queue.snapshot()).toMatchObject({ late: false, problem: null });
  expect(waiting()).toEqual([]);
});

test("ist das Internet wieder da, wartet niemand auf den nächsten Versuch. Während des Sendens passiert dadurch nichts doppelt", async () => {
  const { queue, sent } = setup();
  queue.add(rate(4));
  queue.wake();
  expect(sent).toHaveLength(1);
  await sent[0]!.answer("offline");
  queue.wake();
  queue.wake();
  expect(sent).toHaveLength(2);
  await sent[1]!.answer(DONE);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent).toHaveLength(2);
});

test("bei einer Störung des Servers werden die Abstände länger, höchstens eine Minute", async () => {
  const { queue, sent } = setup();
  queue.add(rate(4));
  const waits = [5, 10, 20, 40, 60, 60];
  for (const [index, seconds] of waits.entries()) {
    await sent[index]!.answer(BROKEN);
    expect(queue.snapshot()).toMatchObject({ late: true, problem: "Störung" });
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 1);
    expect(sent).toHaveLength(index + 1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toHaveLength(index + 2);
  }
  await sent[6]!.answer(DONE);
  queue.add(rate(3));
  await sent[7]!.answer(BROKEN);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(sent).toHaveLength(9);
});

test("dauert das Senden länger als drei Sekunden, steht das da", async () => {
  const { queue, sent } = setup();
  queue.add(rate(4));
  await vi.advanceTimersByTimeAsync(2_999);
  expect(queue.snapshot().late).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(queue.snapshot().late).toBe(true);
  await sent[0]!.answer(DONE);
  expect(queue.snapshot().late).toBe(false);
});

test("was nie geht, fliegt heraus und wird erklärt. Der Rest geht weiter", async () => {
  const { queue, sent, waiting } = setup();
  const good = rate(3);
  queue.add(rate(4));
  queue.add(good);
  await sent[0]!.answer({ error: "Den Eintrag gibt es nicht mehr.", final: "input" });
  expect(queue.snapshot().rejected).toBe("Stimmung: Den Eintrag gibt es nicht mehr.");
  expect(waiting()).toEqual([good]);
  await sent[1]!.answer(DONE);
  // Die Erklärung bleibt stehen, bis jemand sie schließt. Beim nächsten Tippen hätte sie vielleicht noch niemand gesehen.
  queue.add(rate(2));
  expect(queue.snapshot().rejected).toBe("Stimmung: Den Eintrag gibt es nicht mehr.");
  queue.dismiss();
  expect(queue.snapshot().rejected).toBeNull();
});

test("nach dem Anmelden geht es weiter, auch ohne dass jemand das Tagebuch öffnet", async () => {
  const { queue, sent } = setup();
  const first = rate(4);
  queue.add(first);
  await sent[0]!.answer("signedOut");
  await vi.advanceTimersByTimeAsync(120_000);
  queue.wake();
  expect(sent).toHaveLength(1);
  queue.resume();
  expect(sent.map(({ owner, input }) => [owner, input])).toEqual([[A, first], [A, first]]);
  await sent[1]!.answer(DONE);
  expect(queue.snapshot()).toMatchObject({ late: false, problem: null });
});

test("meldet der Server ein anderes Konto, wird alles Wartende verworfen", async () => {
  const { queue, sent } = setup();
  queue.add(rate(4));
  queue.add(rate(3));
  await sent[0]!.answer({ error: "anderes Konto", final: "all" });
  expect(queue.snapshot()).toMatchObject({ inputs: [], rejected: "anderes Konto", late: false });
  await vi.advanceTimersByTimeAsync(120_000);
  expect(sent).toHaveLength(1);
});

test("öffnet jemand anderes das Tagebuch, ist nichts vom Vorigen mehr da, auch nicht, wenn dessen Antwort erst danach kommt", async () => {
  const { queue, sent } = setup();
  queue.add(rate(4));
  queue.add(rate(3));
  queue.open(B);
  expect(queue.snapshot()).toMatchObject({ owner: B, inputs: [], late: false, last: null });
  const own = rate(1);
  queue.add(own);
  await sent[0]!.answer("offline");
  expect(queue.snapshot()).toMatchObject({ inputs: [{ input: own }], problem: null });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(sent.map(({ owner }) => owner)).toEqual([A, B]);
});

test("ist die Anmeldung abgelaufen, wartet alles, bis dasselbe Konto das Tagebuch wieder öffnet", async () => {
  const { queue, sent, waiting } = setup();
  const one = rate(4);
  queue.add(one);
  await sent[0]!.answer("signedOut");
  await vi.advanceTimersByTimeAsync(120_000);
  queue.wake();
  expect(sent).toHaveLength(1);
  expect(waiting()).toEqual([one]);
  queue.open(A);
  expect(sent[1]).toMatchObject({ owner: A, input: one });
});

test("kennt der Server die alte Fassung der App nicht mehr, wird nicht endlos wiederholt", async () => {
  const { queue, sent } = setup();
  queue.add(rate(4));
  await sent[0]!.answer("outdated");
  expect(queue.snapshot()).toMatchObject({ late: true, problem: "outdated" });
  await vi.advanceTimersByTimeAsync(120_000);
  queue.wake();
  queue.open(A);
  expect(sent).toHaveLength(1);
});

test("beim Weitertippen ersetzt die neue Notiz die wartende, aber nie eine, die gerade unterwegs ist, und keine von einem anderen Tag", async () => {
  const { queue, sent, waiting } = setup();
  const [first, second, third, other] = [note("a"), note("ab"), note("abc"), note("gestern", "2026-01-14")];
  for (const one of [first, second, third, other]) queue.add(one);
  expect(waiting()).toEqual([first, third, other]);
  await sent[0]!.answer("offline");
  // Dazwischen lag etwas anderes: Die Reihenfolge bleibt.
  const last = note("abcd");
  queue.add(last);
  expect(waiting()).toEqual([first, third, other, last]);
  const [sauna, screen] = [input({ kind: "field", field: "sauna", value: true }), input({ kind: "field", field: "schirm", value: 1 })];
  queue.add(sauna);
  queue.add(screen);
  expect(waiting().slice(-2)).toEqual([sauna, screen]);
});

test("auch nach sehr vielen Eingaben geht keine wartende verloren", async () => {
  const { queue, sent, waiting } = setup();
  for (let number = 0; number < 150; number++) queue.add(rate(1));
  await sent[0]!.answer(DONE);
  expect(waiting()).toHaveLength(149);
  for (let number = 1; number < 150; number++) await sent[number]!.answer(DONE);
  expect(queue.snapshot().inputs).toHaveLength(100);
});

test("Getränke werden nie zusammengefasst, und jede Änderung ergibt einen neuen Stand für die Anzeige", async () => {
  const { queue, waiting } = setup();
  const seen = vi.fn();
  const stop = queue.subscribe(seen);
  const before = queue.snapshot();
  queue.add(input({ kind: "add", what: "caffeine_mg", amount: 80, drink: "Espresso" }));
  queue.add(input({ kind: "add", what: "caffeine_mg", amount: 80, drink: "Espresso" }));
  expect(waiting()).toHaveLength(2);
  expect(queue.snapshot()).not.toBe(before);
  expect(queue.snapshot()).toBe(queue.snapshot());
  expect(seen).toHaveBeenCalled();
  stop();
  seen.mockClear();
  queue.add(rate(1));
  expect(seen).not.toHaveBeenCalled();
});
