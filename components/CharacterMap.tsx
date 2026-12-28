"use client";
import { useState } from "react";
import { personColor } from "@/lib/player/cast";
import type { CharacterMap as Data } from "@/lib/smart";

const W = 340;
const H = 300;
/** Who is who and who talks to whom: a picture, and the same thing in words below it. */
export function CharacterMap({ map, colorOf: inBook }: { map: Data; colorOf: (name: string) => string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const { people, links } = map;
  // The colour somebody has in the player, unless two in this picture would then look the same.
  const colors = new Map<string, string>();
  for (const { name } of people) {
    const spare = people.map((_, i) => personColor(i)).find((c) => ![...colors.values()].includes(c));
    const own = inBook(name);
    colors.set(name, [...colors.values()].includes(own) && spare ? spare : own);
  }
  const colorOf = (name: string) => colors.get(name)!;
  const most = Math.max(1, ...links.map((l) => l.talks));
  const loud = Math.max(1, ...people.map((p) => p.lines));
  const at = new Map(people.map((p, i) => {
    const turn = (i / people.length) * 2 * Math.PI - Math.PI / 2;
    return [p.name, { x: W / 2 + Math.cos(turn) * (people.length > 1 ? 118 : 0), y: H / 2 + Math.sin(turn) * (people.length > 1 ? 108 : 0) }];
  }));
  const linked = (name: string) => !picked || picked === name || links.some((l) => [l.a, l.b].includes(picked) && [l.a, l.b].includes(name));
  const person = people.find((p) => p.name === picked);
  const shown = links.filter((l) => !picked || l.a === picked || l.b === picked);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
        {links.map((l) => {
          const [a, b] = [at.get(l.a)!, at.get(l.b)!];
          const on = !picked || l.a === picked || l.b === picked;
          return <line key={`${l.a} ${l.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--color-soft)" strokeWidth={1 + (l.talks / most) * 5} strokeLinecap="round" opacity={on ? 0.5 : 0.08} />;
        })}
        {people.map((p) => {
          const { x, y } = at.get(p.name)!;
          const r = 9 + Math.sqrt(p.lines / loud) * 11;
          return (
            <g key={p.name} opacity={linked(p.name) ? 1 : 0.25} onClick={() => setPicked(picked === p.name ? null : p.name)} className="cursor-pointer transition-opacity">
              <circle cx={x} cy={y} r={r} fill={colorOf(p.name)} stroke={picked === p.name ? "var(--color-paper)" : "var(--color-panel)"} strokeWidth="3" />
              <text x={x} y={y + (y < H / 2 ? -r - 6 : r + 14)} textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--color-paper)" stroke="var(--color-panel)" strokeWidth="4" paintOrder="stroke">{p.name.length > 18 ? `${p.name.slice(0, 17)}…` : p.name}</text>
            </g>
          );
        })}
      </svg>
      <div role="group" aria-label="Characters" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {people.map((p) => (
          <button key={p.name} aria-pressed={picked === p.name} onClick={() => setPicked(picked === p.name ? null : p.name)} className="group inline-flex min-h-11 items-center gap-2 text-soft hover:text-paper aria-pressed:text-paper">
            <span className="size-2.5 rounded-full" style={{ background: colorOf(p.name) }} /><span className="ul" aria-pressed={picked === p.name}>{p.name}</span>
          </button>
        ))}
      </div>
      <div aria-live="polite" className="mt-3 text-sm leading-relaxed">
        {person?.about && <p>{person.about}</p>}
        <ul className="mt-2 space-y-1.5 text-soft">
          {shown.slice(0, picked ? 20 : 8).map((l) => <li key={`${l.a} ${l.b}`}><span className="text-paper">{l.a} and {l.b}</span>: {l.how ?? `talk to each other ${l.talks === 1 ? "once" : `${l.talks} times`}`}</li>)}
          {picked && !shown.length && <li>{picked} has not talked to anybody else by name yet.</li>}
        </ul>
      </div>
    </div>
  );
}
