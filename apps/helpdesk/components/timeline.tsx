import { when } from "@/lib/format";

export function Timeline({ notes }: { notes: { at: Date; actor: string; body: string; internal: boolean }[] }) {
  return (
    <ul className="tl">
      {notes.map((n, i) => (
        <li key={i} className={n.actor === "AI triage" ? "ai" : undefined}>
          <b>{n.actor}</b>
          <small>
            {when(n.at)}
            {n.internal ? ", staff only" : ""}
          </small>
          <p style={{ whiteSpace: "pre-wrap" }}>{n.body}</p>
        </li>
      ))}
    </ul>
  );
}
