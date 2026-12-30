// Nachgebaute JPEGs aus Abschnitten. Der Inhalt ist erfunden, nur der Aufbau stimmt.

export const segment = (marker: number, content: Buffer | string) => {
  const body = Buffer.from(content as string, "latin1");
  return Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
};
export const START = Buffer.from([0xff, 0xd8]);
export const END = Buffer.from([0xff, 0xd9]);
export const HEAD = segment(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\0\0");
/** Der Bildkopf: 16 mal 16 Pixel, grau. */
export const FRAME = segment(0xc0, "\x08\0\x10\0\x10\x01\x01\x11\0");
export const TABLES = Buffer.concat([segment(0xdb, "\0".repeat(65)), FRAME, segment(0xc4, "\0".repeat(20))]);
/** Bilddaten mit den beiden erlaubten Folgen nach 0xff: eine 0 und eine Marke zum Neuansetzen. */
export const scan = (size = 40) => Buffer.concat([segment(0xda, "\x01\x01\0\0?\0"), Buffer.from([0x12, 0xff, 0, 0x34, 0xff, 0xd0]), Buffer.alloc(size, 0x56)]);
/** Angaben, wie eine Kamera sie schreibt, mit einem erfundenen Aufnahmeort. */
export const PLACE = segment(0xe1, "Exif\0\0Aufnahmeort: erfunden");

export const jpeg = (size?: number) => Buffer.concat([START, HEAD, TABLES, scan(size), END]);
