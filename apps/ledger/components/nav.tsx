"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as I from "lucide-react";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; count?: number; group?: string };

const ICONS = {
  home: I.LayoutDashboard, inbox: I.Inbox, bank: I.Landmark, store: I.Store, chart: I.BarChart3, file: I.FileSpreadsheet, settings: I.Settings,
  mail: I.Mail, log: I.ScrollText, upload: I.Upload, users: I.Users,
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
