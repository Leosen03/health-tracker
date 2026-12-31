"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Avatar } from "../freunde/bild";
import { WhenReady } from "../tagebuch/bereit";
import { Picture } from "./bild";
import type { Cover, Kind } from "./geteilt";
import styles from "./teilen.module.css";

function Card({ cover: { id, name, detail, art, by, fresh, group } }: { cover: Cover }) {
  const own = useId();
  return (
    <li>
      <Link className={styles.cover} href={`/wir/plaene/${id}`} aria-labelledby={`${own}n`} aria-describedby={`${own}d`}>
        <Picture art={art} />
        <span className={styles.text}>
          <strong id={`${own}n`}>{name}</strong>
          <span id={`${own}d`}>
            <span className={styles.detail}>{detail}{group !== null && <><br />{group}</>}</span>
            <span className={styles.by}><Avatar person={by} /><span>{by.me ? "Von dir" : by.username}</span>{fresh && <em>Neu</em>}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

export const Covers = ({ covers }: { covers: Cover[] }) => (
  <ul role="list" className={styles.covers} aria-label="Geteilte Pläne und Rezepte">{covers.map((cover) => <Card key={cover.id} cover={cover} />)}</ul>
);

const filters: { value: Kind | "all"; label: string }[] = [{ value: "all", label: "Alle" }, { value: "plan", label: "Pläne" }, { value: "recipe", label: "Rezepte" }];

/** Alles Geteilte. Der Umschalter kommt erst, wenn es beides gibt. */
export function Gallery({ covers }: { covers: Cover[] }) {
  const [filter, setFilter] = useState<Kind | "all">("all");
  const both = new Set(covers.map(({ kind }) => kind)).size > 1;
  return (
    <>
      {both && (
        <WhenReady>
          <fieldset className={styles.filter}>
            <legend>Anzeigen</legend>
            <div>{filters.map(({ value, label }) => <label key={value}><input type="radio" name="anzeigen" checked={filter === value} onChange={() => setFilter(value)} />{label}</label>)}</div>
          </fieldset>
        </WhenReady>
      )}
      <Covers covers={both && filter !== "all" ? covers.filter(({ kind }) => kind === filter) : covers} />
    </>
  );
}
