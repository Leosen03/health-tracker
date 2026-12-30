import { describe, expect, test } from "vitest";
import { END, FRAME, HEAD, PLACE, START, TABLES, jpeg, scan, segment } from "../tests/support/jpeg";
import { MAX_PHOTO, bareJpeg, isBarePhoto } from "./foto";

const bare = (...parts: Buffer[]) => {
  const result = bareJpeg(new Uint8Array(Buffer.concat(parts)));
  return result && Buffer.from(result);
};

describe("Angaben im Foto", () => {
  test("ein reines Foto bleibt Byte für Byte gleich", () => {
    expect(bare(jpeg())).toEqual(jpeg());
    expect(bare(START, TABLES, scan(), END)).toEqual(Buffer.concat([START, TABLES, scan(), END])); // ohne den Kopf „JFIF“
    // Stufenweise aufgebaut: mehrere Durchgänge mit Tabellen dazwischen.
    const steps = [START, HEAD, TABLES, scan(), segment(0xc4, "\0".repeat(20)), scan(7), END];
    expect(bare(...steps)).toEqual(Buffer.concat(steps));
    const marks = [START, HEAD, TABLES, segment(0xdd, "\0\x04"), scan(), END];
    expect(bare(...marks)).toEqual(Buffer.concat(marks));
  });

  test.each([
    ["Aufnahmeort (Exif)", PLACE],
    ["XMP", segment(0xe1, "http://ns.adobe.com/xap/1.0/\0<x:xmpmeta/>")],
    ["Farbprofil", segment(0xe2, "ICC_PROFILE\0\x01\x01")],
    ["Photoshop", segment(0xed, "Photoshop 3.0\x008BIM")],
    ["Kommentar", segment(0xfe, "Aufnahmeort: erfunden")],
    ["unbekannter Abschnitt", segment(0xef, "x")],
    ["zweiter Kopf", HEAD],
    ["Kopf mit Vorschaubild", segment(0xe0, "JFXX\0\x10")],
    ["Füllbyte", Buffer.from([0xff])],
  ])("%s fällt am Anfang und zwischen den Bilddaten weg, und der Server lehnt es ab", (_, extra) => {
    for (const parts of [[START, HEAD, extra, TABLES, scan(), END], [START, HEAD, TABLES, scan(), extra, END]]) {
      expect(bare(...parts)).toEqual(jpeg());
      expect(isBarePhoto(new Uint8Array(Buffer.concat(parts)))).toBe(false);
    }
  });

  test("so schreibt Safari auf dem iPhone ein frisch gezeichnetes Bild: mit Exif und Photoshop-Block, aber lesbar", () => {
    const size = "MM\0*\0\0\0\x08\0\x01\x87i\0\x04\0\0\0\x01\0\0\0\x1a\0\0\0\0";
    expect(bare(START, HEAD, segment(0xe1, `Exif\0\0${size}`), segment(0xed, "Photoshop 3.0\x008BIM"), TABLES, scan(), END)).toEqual(jpeg());
  });

  test("was hinter dem Bild hängt, fällt weg", () => {
    expect(bare(jpeg(), Buffer.from("Aufnahmeort"))).toEqual(jpeg());
    expect(isBarePhoto(new Uint8Array(Buffer.concat([jpeg(), PLACE])))).toBe(false);
  });
});

test.each([
  ["leer", Buffer.alloc(0)],
  ["nur der Anfang", Buffer.from([0xff, 0xd8, 0xff])],
  ["Anfang und Ende ohne Bild", Buffer.concat([START, END])],
  ["PNG", Buffer.from("\x89PNG\r\n\x1a\n", "latin1")],
  ["HTML mit JPEG-Anfang", Buffer.concat([START, Buffer.from("\xff<script>alert(1)</script>", "latin1")])],
  ["abgeschnitten", jpeg().subarray(0, -2)],
  ["Länge zeigt über das Ende", Buffer.concat([START, Buffer.from([0xff, 0xdb, 0xff, 0xff, 1])])],
  ["ohne Bildkopf", Buffer.concat([START, HEAD, scan(), END])],
  ["zwei Bildköpfe", Buffer.concat([START, HEAD, TABLES, FRAME, scan(), END])],
  ["Bildkopf mit angehängtem Text", Buffer.concat([START, segment(0xc0, "\x08\0\x10\0\x10\x01\x01\x11\0Aufnahmeort"), scan(), END])],
  ["Abstand der Marken mit angehängtem Text", Buffer.concat([START, TABLES, segment(0xdd, "\0\x04Aufnahmeort"), scan(), END])],
  ["Länge null", Buffer.concat([START, Buffer.from([0xff, 0xdb, 0, 0]), END])],
])("kein Foto: %s", (_, file) => {
  expect(bareJpeg(new Uint8Array(file))).toBeNull();
  expect(isBarePhoto(new Uint8Array(file))).toBe(false);
});

test("die Größe gilt auf das Byte genau", () => {
  const rest = jpeg(0).length;
  expect(isBarePhoto(new Uint8Array(jpeg(MAX_PHOTO - rest)))).toBe(true);
  expect(isBarePhoto(new Uint8Array(jpeg(MAX_PHOTO - rest + 1)))).toBe(false);
});
