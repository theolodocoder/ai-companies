"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronsUpDown, Check } from "lucide-react";
import { switchRole } from "@/lib/actions";
import type { Role } from "@/lib/session";

type P = { role: Role; name: string; initials: string; detail: string };

export function AccountMenu({ current, people }: { current: Role; people: P[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);
  const me = people.find((p) => p.role === current)!;
  useEffect(() => {
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <div className="acct" ref={ref}>
      {open && (
        <div className="menu" role="menu">
          <p>Switch account</p>
          {people.map((p) => (
            <button key={p.role} role="menuitemradio" aria-checked={p.role === current} disabled={pending} onClick={() => start(() => switchRole(p.role))}>
              <span className={`av ${p.role}`}>{p.initials}</span>
              <span>
                <b>{p.name}</b>
                <small>{p.detail}</small>
              </span>
              {p.role === current && <Check size={16} aria-hidden />}
            </button>
          ))}
        </div>
      )}
      <button className="acct-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={`av ${me.role}`}>{me.initials}</span>
        <span>
          <b>{me.name}</b>
          <small>{me.detail}</small>
        </span>
        <ChevronsUpDown size={15} aria-hidden />
      </button>
    </div>
  );
}
