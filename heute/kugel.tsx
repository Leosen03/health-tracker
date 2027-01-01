"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { prepare, toRgb } from "../ui/grafik";
import { Icon } from "../ui/symbole";
import type { Discovery } from "./entdeckung";
import styles from "./kugel.module.css";

/** Eine Glaskugel, in der leuchtende Flüssigkeit steigt. `level` ist der Füllstand von 0 bis 1, `colors` sind die Farben der Funken. */
const FRAGMENT = `precision highp float;
uniform float size, time, level, live, slosh, burst;
uniform vec3 c[6];

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) {
  float sum = 0.0, weight = 0.5;
  for (int i = 0; i < 4; i++) { sum += weight * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; weight *= 0.5; }
  return sum;
}
// Die sechs Farben im Kreis, weich ineinander.
vec3 hue(float t) {
  t = fract(t) * 6.0;
  vec3 sum = vec3(0);
  for (int i = 0; i < 6; i++) {
    float d = abs(t - float(i));
    sum += c[i] * max(0.0, 1.0 - min(d, 6.0 - d));
  }
  return sum;
}

void main() {
  vec2 p = (gl_FragCoord.xy / size * 2.0 - 1.0) * 1.42;
  float d = length(p);
  if (d > 1.42) { gl_FragColor = vec4(0); return; }
  vec3 n = vec3(p, sqrt(max(1.0 - d * d, 0.0)));

  vec2 q = p * (1.15 - 0.35 * n.z);
  float first = clouds(q * 1.5 + vec2(time * 0.07, -time * 0.05));
  float flow = clouds(q * 1.3 + first * 2.4 + vec2(-time * 0.06, -time * 0.10) + 5.0);
  vec3 liquid = hue(flow * 1.7 + p.x * 0.10 + time * 0.015);
  liquid = liquid * (0.55 + 0.85 * first) + pow(flow, 4.0) * 1.1;

  float wave = live * (0.030 * sin(p.x * 3.6 + time * 1.5) + 0.018 * sin(p.x * 7.0 - time * 2.1)) + slosh * 0.20 * sin(p.x * 2.6 + time * 7.0);
  float top = -1.06 + 2.12 * level + wave * (1.0 - smoothstep(0.93, 1.0, level));
  float filled = 1.0 - smoothstep(top - 0.015, top + 0.015, p.y);
  float line = exp(-abs(p.y - top) * 34.0) * (1.0 - smoothstep(0.93, 1.0, level));

  vec3 glass = vec3(0.085, 0.080, 0.165) + 0.10 * hue(0.1) * exp(-max(p.y - top, 0.0) * 2.6) + 1.5 * (1.0 - level) * first * first * hue(flow * 1.7 + time * 0.015);
  vec3 color = mix(glass, liquid, filled);
  color += line * (0.35 + 0.5 * hue(p.x * 0.3 + 0.2));

  // Kleine Funken steigen auf.
  vec2 cell = vec2(p.x * 9.0, p.y * 9.0 - time * 0.5);
  float seed = hash(floor(cell));
  vec2 inCell = fract(cell) - 0.5 - 0.3 * vec2(sin(seed * 40.0), cos(seed * 70.0));
  color += step(0.80, seed) * exp(-dot(inCell, inCell) * 60.0) * (0.5 + 0.5 * sin(time * 2.0 + seed * 50.0)) * filled * 0.9;

  // Dicke am Rand, Licht von oben links, Gegenlicht unten rechts.
  color *= 0.72 + 0.38 * n.z;
  vec3 light = normalize(vec3(-0.5, 0.7, 0.75));
  color += pow(max(dot(n, light), 0.0), 60.0) * 0.75 + pow(max(dot(n, normalize(vec3(-0.35, 0.85, 0.35))), 0.0), 14.0) * 0.13;
  float rim = smoothstep(0.80, 0.99, d);
  color += rim * (0.16 + 0.55 * level) * hue(atan(p.y, p.x) / 6.28318 + time * 0.02) * (0.55 + 0.45 * dot(p, vec2(0.6, -0.7)));

  float inside = 1.0 - smoothstep(0.985, 1.0, d);
  float halo = exp(-max(d - 0.98, 0.0) * 6.5) * (0.08 + 0.55 * level * level);
  float away = (d - 1.0 - burst * 0.42) * 15.0;
  float ring = exp(-away * away) * (1.0 - burst) * step(0.001, burst);
  float around = min((halo + ring) * (1.0 - smoothstep(1.2, 1.42, d)), 1.0);
  vec3 outer = hue(atan(p.y, p.x) / 6.28318 + time * 0.03) * 1.1 + ring * 0.4;
  gl_FragColor = vec4(color * inside + outer * (1.0 - inside) * around, inside + (1.0 - inside) * around);
}`;

/** Ohne einen einzigen Funken schimmern alle sechs Farben gedämpft im Glas: So kann es aussehen. */
const EMPTY = ["#b0588a", "#4a86b8", "#5a9a78", "#7d68b8", "#b07a58", "#a8935a"];

/** Was dieses Gerät heute schon gezeigt hat: wie voll die Kugel war und ob die Entdeckung offen ist. Ohne Speicher zeigt es einfach alles neu. */
type Seen = { day: string; count: number; open: boolean };
function readSeen(person: string, day: string): Seen {
  try {
    const seen = JSON.parse(localStorage.getItem(`kugel:${person}`) ?? "null") as Seen | null;
    if (seen?.day === day) return { day, count: Number(seen.count) || 0, open: seen.open === true };
  } catch {
    // Gesperrter oder kaputter Speicher.
  }
  return { day, count: 0, open: false };
}
function writeSeen(person: string, seen: Seen) {
  try {
    localStorage.setItem(`kugel:${person}`, JSON.stringify(seen));
  } catch {
    // Dann eben beim nächsten Mal wieder von vorn.
  }
}

/**
 * Die Kugel. Alles, was sie zeigt, steht daneben als Text, deshalb wird sie nicht vorgelesen.
 * Nach einem neuen Eintrag steigt sie vom letzten gesehenen Stand, mit dem dritten Funken leuchtet sie auf. Antippen lässt sie schwappen.
 */
export function Orb({ person, day, colors, full }: { person: string; day: string; colors: string[]; full: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const push = useRef(() => {});
  const palette = colors.join();

  useEffect(() => {
    const canvas = ref.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    canvas.width = canvas.height = Math.round(canvas.offsetWidth * Math.min(devicePixelRatio, 2));
    const list = palette ? palette.split(",") : [];
    const levelOf = (count: number) => (count >= full ? 1 : 0.1 + (0.8 * count) / full);
    const before = readSeen(person, day);
    const from = Math.min(before.count, list.length);
    const grows = list.length > from;
    const completes = list.length >= full && from < full;

    let gl: WebGLRenderingContext | undefined;
    let paint: ((now: number) => void) | null = null;
    let frame = 0;
    let visible = true;
    let pushed = -Infinity;
    const mounted = performance.now();
    /** Seit wann die Kugel zu sehen ist. Vorher steigt nichts, sonst verpasst man es beim Abhaken weiter unten. */
    let begin = Infinity;
    let last = 0;
    const draw = (now: number) => {
      frame = 0;
      if (!paint) return;
      // Fließt sie nur vor sich hin, reicht das halbe Tempo. Das schont den Akku.
      if (now - last > 30 || now - begin < 4000 || now - pushed < 3000) {
        paint(now);
        last = now;
      }
      canvas.dataset.drawn = "";
      if (visible && !calm.matches) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    push.current = () => { pushed = performance.now(); };
    const start = () => {
      const ready = prepare(canvas, FRAGMENT);
      if (!ready) return;
      const { at } = ready;
      gl = ready.gl;
      const { gl: context } = ready;
      const shown = list.length ? list : EMPTY;
      context.uniform3fv(at("c"), Array.from({ length: 6 }, (_, index) => toRgb(shown[Math.floor((index * shown.length) / 6)]!)).flat());
      context.uniform1f(at("size"), canvas.width);
      const [time, level, live, slosh, burst] = [at("time"), at("level"), at("live"), at("slosh"), at("burst")];
      paint = (now) => {
        const moving = !calm.matches;
        const seconds = Math.max(0, now - begin) / 1000;
        // Kurz warten, damit man das Steigen sieht, dann mit etwas Schwung ankommen.
        const rise = moving && grows ? Math.min(1, Math.max(0, (seconds - 0.5) / 1.6)) : 1;
        const eased = 1 - (1 - rise) ** 3;
        const since = Math.max(0, now - pushed) / 1000;
        context.uniform1f(time, moving ? (now - mounted) / 1000 + 8 : 8);
        context.uniform1f(level, levelOf(from) + (levelOf(list.length) - levelOf(from)) * eased);
        context.uniform1f(live, moving ? 1 : 0);
        context.uniform1f(slosh, moving ? Math.exp(-2.4 * since) + (grows && rise > 0 ? 0.5 * Math.exp(-1.6 * (seconds - 0.5)) : 0) : 0);
        context.uniform1f(burst, moving && completes ? Math.min(1, Math.max(0, (seconds - 1.7) / 1.3)) : 0);
        context.drawArrays(context.TRIANGLES, 0, 3);
      };
      wake();
    };
    // iOS nimmt Apps im Hintergrund die Grafikkarte weg und gibt sie später zurück.
    const lost = (event: Event) => {
      event.preventDefault();
      paint = null;
      delete canvas.dataset.drawn;
    };
    const watcher = new IntersectionObserver((entries) => {
      const { isIntersecting, intersectionRatio } = entries.at(-1)!;
      visible = isIntersecting;
      if (intersectionRatio >= 0.5 && begin === Infinity) {
        begin = performance.now();
        writeSeen(person, { ...readSeen(person, day), count: list.length });
      }
      if (visible) wake();
    }, { threshold: [0, 0.5] });
    start();
    watcher.observe(canvas);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", start);
    calm.addEventListener("change", wake);
    return () => {
      cancelAnimationFrame(frame);
      paint = null;
      push.current = () => {};
      watcher.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", start);
      calm.removeEventListener("change", wake);
      // Browser erlauben nur wenige Zeichenflächen zugleich.
      setTimeout(() => canvas.isConnected || gl?.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, [person, day, palette, full]);

  return <canvas ref={ref} className={styles.orb} aria-hidden="true" onPointerDown={() => push.current()} />;
}

/** Nur dieses Bauteil ändert den Stand, deshalb gibt es nichts zu beobachten. */
const unchanging = () => () => {};

/** Die Entdeckung eines vollen Tages. Sie bleibt zu, bis jemand sie öffnet, danach steht sie den Rest des Tages offen da. */
export function Reveal({ person, day, discovery: { question, answer, detail } }: { person: string; day: string; discovery: Discovery }) {
  const [opened, setOpened] = useState(false);
  const before = useSyncExternalStore(unchanging, () => readSeen(person, day).open, () => false);
  const open = opened ? "now" : before ? "before" : "closed";
  // Der Knopf verschwindet beim Antippen. Der Fokus geht auf die Antwort, sonst finge die Tastatur wieder oben an.
  const focus = useCallback((element: HTMLParagraphElement | null) => element?.focus({ preventScroll: true }), []);
  const show = () => {
    writeSeen(person, { ...readSeen(person, day), open: true });
    setOpened(true);
  };
  return (
    <div className={styles.found} data-open={open === "closed" ? undefined : open}>
      <p className={styles.question}>{question}</p>
      {open === "closed"
        ? <button type="button" className={styles.action} onClick={show}><Icon name="star" />Entdeckung öffnen</button>
        : <><p ref={open === "now" ? focus : undefined} tabIndex={-1} className={styles.answer}>{answer}</p><p className={styles.detail}>{detail}</p></>}
    </div>
  );
}
