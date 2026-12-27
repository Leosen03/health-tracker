"use client";

import { useRef, useState, useTransition } from "react";
import { send } from "../gewohnheiten/haken";
import sorting from "../training/training.module.css";
import { Actions, Button, ButtonLink, List, Notice, Section, SwitchRow } from "../ui/bausteine";
import { Icon } from "../ui/symbole";
import { type Block, arrange, blocks, moveBlock, toggleBlock, usualHome, withRest } from "./startseite";
import { saveHome } from "./startseite-aktion";

/** Schalter für jeden Baustein und die Reihenfolge. Jede Änderung wird sofort gespeichert. */
export function HomeChoice({ home: stored, own: changed }: { home: Block[]; own: boolean }) {
  const [home, setHome] = useState(stored);
  const [order, setOrder] = useState(() => withRest(stored));
  const [own, setOwn] = useState(changed);
  const [sort, setSort] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [, start] = useTransition();
  const [moved, setMoved] = useState("");
  const sorter = useRef<HTMLButtonElement>(null);
  const last = useRef(0);
  const save = (next: Block[] | null) => {
    setOwn(next !== null);
    const mine = ++last.current;
    start(async () => {
      const failed = await send(() => saveHome(next));
      // Next.js schickt eine nach der anderen. Es zählt nur, ob die letzte angekommen ist.
      if (mine === last.current) setProblem(failed);
    });
  };
  const change = (next: Block[]) => { setHome(next); setOrder(arrange(order, next)); save(next); };
  const move = (block: Block, by: 1 | -1) => {
    const next = moveBlock(home, block, by);
    change(next);
    setMoved(`${blocks[block].name}: Stelle ${next.indexOf(block) + 1} von ${next.length}`);
  };
  // Diese beiden Knöpfe verschwinden nach dem Tippen, deshalb bekommt ein anderer den Fokus.
  const refocus = () => requestAnimationFrame(() => sorter.current?.focus());
  const reset = () => { setHome(usualHome); setOrder(withRest(usualHome)); save(null); refocus(); };
  const retry = () => { setProblem(undefined); save(own ? home : null); refocus(); };
  return (
    <>
      <Section title={sort ? "Reihenfolge" : "Bausteine"} footnote={sort ? undefined : "Neue Bausteine stehen erst einmal unten. Mit „Reihenfolge ändern“ schiebst du sie nach oben."}>
        {sort ? (
          <ol role="list" aria-label="Reihenfolge auf der Startseite" className={sorting.steps}>
            {home.map((block, index) => (
              <li key={block} className={sorting.sort}>
                <span className={sorting.stepName}>{blocks[block].name}</span>
                <button type="button" aria-label={`${blocks[block].name}: früher`} aria-disabled={index === 0} onClick={() => index > 0 && move(block, -1)}><Icon name="up" /></button>
                <button type="button" aria-label={`${blocks[block].name}: später`} aria-disabled={index === home.length - 1} onClick={() => index < home.length - 1 && move(block, 1)}><Icon name="down" /></button>
              </li>
            ))}
          </ol>
        ) : (
          <List label="Bausteine">
            {order.map((block) => {
              const { name, detail, icon, color } = blocks[block];
              return <SwitchRow key={block} name={name} detail={detail} badge={{ icon, color }} checked={home.includes(block)} onChange={() => change(toggleBlock(order, home, block))} />;
            })}
          </List>
        )}
        <p role="status" className={sorting.hidden}>{moved}</p>
        {problem && <><Notice tone="bad">{problem}</Notice><Actions><Button onClick={retry}>Noch einmal speichern</Button></Actions></>}
        <Actions>
          {(sort || home.length > 1) && <Button ref={sorter} onClick={() => { setSort(!sort); setMoved(""); }}>{sort ? "Fertig sortiert" : "Reihenfolge ändern"}</Button>}
          {own && !sort && <Button look="plain" onClick={reset}>Wie am Anfang</Button>}
        </Actions>
      </Section>
      <Actions><ButtonLink look="primary" href="/">Zu „Heute“</ButtonLink></Actions>
    </>
  );
}
