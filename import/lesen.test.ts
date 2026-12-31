import { describe, expect, it } from "vitest";
import { exportZip, record, watch, xml, zip } from "../tests/support/export";
import { readExport } from "./lesen";

const file = (data: Buffer | string) => new Blob([typeof data === "string" ? data : new Uint8Array(data)]);
const pulse = record("pulse", "2026-01-15 00:00:00 +0100", "2026-01-15 23:00:00 +0100", 52);
const values = async (data: Buffer | string) => (await readExport(file(data))).values;
const expected = [{ day: "2026-01-15", metric: "resting_hr", value: 52 }];

describe("Export lesen", () => {
  it("findet die Werte in der ZIP-Datei des iPhones", async () => {
    expect(await values(exportZip([pulse]))).toEqual(expected);
  });

  it("liest auch unverkleinerte, sehr große und schon entpackte Dateien", async () => {
    expect(await values(exportZip([pulse], undefined, { stored: true }))).toEqual(expected);
    expect(await values(exportZip([pulse], undefined, { large: true }))).toEqual(expected);
    expect(await values(xml([pulse]))).toEqual(expected);
  });

  it("findet den Export auch unter einem anderen Namen", async () => {
    expect(await values(zip({ "apple_health_export/Exportación.xml": xml([pulse]), "apple_health_export/export_cda.xml": "<a/>" }))).toEqual(expected);
  });

  it("stimmt bei jeder Stückelung und meldet den Fortschritt", async () => {
    const records = Array.from({ length: 28 }, (_, index) => record("steps", `2026-01-${String(index + 1).padStart(2, "0")} 12:00:00 +0100`, `2026-01-${String(index + 1).padStart(2, "0")} 12:05:00 +0100`, 100 + index, { ...watch, name: "Uhr „ä“ 🏃" }));
    const bytes = new TextEncoder().encode(xml(records, "2026-02-20 09:00:00 +0100"));
    const whole = (await readExport(new Blob([bytes]))).values;
    expect(whole).toHaveLength(28);
    for (const size of [7, 64, 333, 5000]) {
      const blob = new Blob([bytes]);
      const steps: number[] = [];
      blob.stream = () => new ReadableStream({
        start(controller) {
          for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
          controller.close();
        },
      });
      expect((await readExport(blob, (share) => steps.push(share))).values).toEqual(whole);
      expect(steps.at(-1)).toBe(1);
      expect(steps).toEqual([...steps].sort((a, b) => a - b));
    }
  });

  it("sagt verständlich, was mit der Datei nicht stimmt", async () => {
    const good = exportZip([pulse]);
    const broken = Buffer.from(good);
    broken.fill(0xff, 90, 200);
    const cases: [Buffer | string, RegExp][] = [
      ["", /leer/],
      ["Einkaufsliste", /kein Export aus Apple Health/],
      [zip({ "urlaub.jpg": "Bild" }), /kein Export aus Apple Health/],
      [zip({ "seite.xml": "<html></html>" }), /kein Export aus Apple Health/],
      [good.subarray(0, good.length - 400), /unvollständig/],
      [broken, /beschädigt/],
      [xml([pulse]).slice(0, -40), /unvollständig/],
      [xml([record("heart", "2026-01-15 08:00:00 +0100", "2026-01-15 08:00:00 +0100", 70)]), /keine Werte/],
    ];
    for (const [data, message] of cases) await expect(readExport(file(data)), String(message)).rejects.toThrow(message);
  });
});

describe("Strecken im Export", () => {
  const point = (at: number) => `<trkpt lon="-40" lat="${(at * 3) / 111_194.93}"><time>${new Date(Date.parse("2026-01-15T17:00:00Z") + at * 1000).toISOString()}</time></trkpt>`;
  const gpx = `<gpx>${Array.from({ length: 201 }, (_, at) => point(at)).join("")}</gpx>`;
  const workout = (type: string, path: string) => ` <Workout workoutActivityType="HKWorkoutActivityType${type}" duration="3" durationUnit="min">\n  <MetadataEntry key="HKTimeZone" value="America/New_York"/>\n  <WorkoutRoute sourceName="Uhr">\n   <FileReference path="/workout-routes/${path}"/>\n  </WorkoutRoute>\n </Workout>`;
  const routes = async (workouts: string[], files: Record<string, string>, options = {}) =>
    (await readExport(file(zip({ "apple_health_export/Export.xml": xml([pulse, ...workouts]), ...Object.fromEntries(Object.entries(files).map(([name, text]) => [`apple_health_export/workout-routes/${name}`, text])) }, options)))).routes;

  it("nimmt nur Läufe, und von ihnen nur die Form", async () => {
    const found = await routes([workout("Walking", "geh.gpx"), workout("Running", "lauf.gpx"), ' <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="3"/>'], { "geh.gpx": gpx, "lauf.gpx": gpx });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ startedAt: "2026-01-15T17:00:00.000Z", meters: 600, seconds: 200 });
    expect(JSON.stringify(found)).not.toMatch(/lat|lon|-40/);
    expect(found[0]!.timeZone).toBe("America/New_York");
    expect(await routes([workout("Running", "lauf.gpx")], { "lauf.gpx": gpx }, { stored: true })).toHaveLength(1);
  });

  it("eine fehlende oder kaputte Strecke hält die Messwerte nicht auf", async () => {
    expect(await routes([workout("Running", "weg.gpx"), workout("Running", "leer.gpx")], { "leer.gpx": "kein gpx" })).toEqual([]);
    // Ohne ZIP fehlen die Strecken. Das wird gezählt, damit es auffällt.
    expect(await readExport(file(xml([pulse, workout("Running", "lauf.gpx")])))).toMatchObject({ routes: [], lost: 1 });
  });

  it("liest Pausen und mehrere Dateien eines Laufs, auch ohne Ordner darüber", async () => {
    const half = (from: number, to: number) => `<gpx>${Array.from({ length: to - from + 1 }, (_, at) => point(from + at)).join("")}</gpx>`;
    const run = ` <Workout workoutActivityType="HKWorkoutActivityTypeRunning" duration="2.5">\n  <WorkoutEvent type="HKWorkoutEventTypePause" date="2026-01-15 18:01:00 +0100"/>\n  <WorkoutEvent type="HKWorkoutEventTypeResume" date="2026-01-15 18:01:50 +0100"/>\n  <WorkoutRoute><FileReference path="/workout-routes/a.gpx"/></WorkoutRoute>\n  <WorkoutRoute><FileReference path="/workout-routes/b.gpx"/></WorkoutRoute>\n </Workout>`;
    const { routes: found, lost } = await readExport(file(zip({ "Export.xml": xml([pulse, run]), "workout-routes/a.gpx": half(0, 100), "workout-routes/b.gpx": half(101, 200) })));
    expect(found).toHaveLength(1);
    expect(found[0]!.seconds).toBe(150);
    expect(lost).toBe(0);
  });
});
