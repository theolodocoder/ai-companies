"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as I from "lucide-react";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; count?: number; group?: string };

const ICONS = {
  inbox: I.Inbox, truck: I.Truck, map: I.Route, calendar: I.CalendarClock, building: I.Building2, shield: I.ShieldAlert, tag: I.Tags,
  log: I.ScrollText, bot: I.Bot, mail: I.Mail, package: I.Package, messages: I.MessagesSquare, file: I.FileText,
};

export function Nav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  let group: string | undefined;
  return (
    <nav className="links" aria-label="Main">
      {items.map((it) => {
        const Icon = ICONS[it.icon];
        const on = path === it.href || (it.href.split("/").length > 2 && path.startsWith(it.href + "/"));
        const head = it.group && it.group !== group ? it.group : null;
        group = it.group ?? group;
        return (
          <div key={it.href}>
            {head && <h6>{head}</h6>}
            <Link href={it.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              <Icon size={16} strokeWidth={1.75} aria-hidden />
              {it.label}
              {!!it.count && <span className="n">{it.count}</span>}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}
