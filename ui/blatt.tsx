"use client";

import { Fragment, type ReactNode, type Ref, useId, useRef, useState } from "react";
import styles from "./bausteine.module.css";
import { Button } from "./knopf";
import { Icon, type IconName } from "./symbole";

/** Das Blatt ohne seinen Knopf, für mehrere Knöpfe, die dasselbe öffnen. Esc, „Schließen“ und Tippen daneben schließen es. */
export function SheetBox({ ref, title, onClose, children }: { ref: Ref<HTMLDialogElement>; title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <dialog ref={ref} className={styles.sheet} aria-labelledby={id} onClose={onClose} onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}>
      <div className={styles.sheetBody}>
        <div className={styles.sheetHead}>
          <h2 id={id}>{title}</h2>
          <button type="button" className={styles.round} aria-label="Schließen" onClick={(event) => event.currentTarget.closest("dialog")!.close()}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/**
 * Knopf, der ein Blatt für eine kurze Aufgabe öffnet. Esc, „Schließen“ und Tippen daneben schließen es.
 * `round` zeigt nur das Symbol, `row` macht eine ganze Zeile zum Knopf. Der Inhalt beginnt bei jedem Öffnen neu.
 */
export function Sheet({ label, icon, look, round, row, rowClass, late, title, children }: {
  label: string; icon?: IconName; look?: "primary" | "secondary" | "plain"; round?: boolean; row?: ReactNode; rowClass?: string; /** Schwerer Inhalt entsteht erst beim ersten Öffnen, in Zeilen immer. */ late?: boolean; title: string; children: ReactNode;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(0);
  const open = () => {
    setOpened((count) => count + 1);
    dialog.current?.showModal();
  };
  return (
    <>
      {row
        ? <button ref={opener} type="button" className={rowClass} aria-haspopup="dialog" onClick={open}>{row}</button>
        : round && icon
        ? <button ref={opener} type="button" className={styles.round} aria-haspopup="dialog" aria-label={label} onClick={open}><Icon name={icon} /></button>
        : <Button ref={opener} look={look} icon={icon} aria-haspopup="dialog" onClick={open}>{label}</Button>}
      {/* Safari gibt einem angetippten Knopf keinen Fokus, deshalb setzen wir ihn beim Schließen selbst. */}
      <SheetBox ref={dialog} title={title} onClose={() => opener.current?.focus()}>
        {/* In langen Listen entsteht der Inhalt erst beim ersten Öffnen. */}
        {(!(row || late) || opened > 0) && <Fragment key={opened}>{children}</Fragment>}
      </SheetBox>
    </>
  );
}
