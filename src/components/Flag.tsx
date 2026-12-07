import type { ReactNode } from "react";
import type { Lang } from "@/types";

// Drawn as SVG because Windows has no flag emoji (it shows two letters instead).
// Simplified for a small size.
const star = (cx: number, cy: number, r: number, fill: string) => (
  <polygon
    fill={fill}
    points={Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const d = i % 2 ? r * 0.4 : r;
      return `${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`;
    }).join(" ")}
  />
);

const FLAGS: Partial<Record<Lang, ReactNode>> = {
  en: (
    <>
      <path fill="#012169" d="M0 0h24v16H0z" />
      <path stroke="#fff" strokeWidth="3.2" d="M0 0l24 16M24 0L0 16" />
      <path stroke="#C8102E" strokeWidth="1.2" d="M0 0l24 16M24 0L0 16" />
      <path stroke="#fff" strokeWidth="5.4" d="M12 0v16M0 8h24" />
      <path stroke="#C8102E" strokeWidth="3.2" d="M12 0v16M0 8h24" />
    </>
  ),
  ms: (
    <>
      <path fill="#fff" d="M0 0h24v16H0z" />
      <path stroke="#CC0001" strokeWidth="1.15" d="M0 .57h24M0 2.86h24M0 5.14h24M0 7.43h24M0 9.71h24M0 12h24M0 14.29h24" />
      <path fill="#010066" d="M0 0h12v9.14H0z" />
      <circle cx="4.6" cy="4.6" r="3.2" fill="#FC0" />
      <circle cx="5.6" cy="4.6" r="2.7" fill="#010066" />
      {star(7.8, 4.6, 2.3, "#FC0")}
    </>
  ),
  zh: (
    <>
      <path fill="#DE2910" d="M0 0h24v16H0z" />
      {star(5, 5, 3.2, "#FFDE00")}
      {star(10, 2, 1.1, "#FFDE00")}
      {star(11.8, 4.2, 1.1, "#FFDE00")}
      {star(11.8, 7, 1.1, "#FFDE00")}
      {star(10, 9.2, 1.1, "#FFDE00")}
    </>
  ),
  bn: (
    <>
      <path fill="#006A4E" d="M0 0h24v16H0z" />
      <circle cx="10.8" cy="8" r="4.8" fill="#F42A41" />
    </>
  ),
  my: (
    <>
      <path fill="#FECB00" d="M0 0h24v5.34H0z" />
      <path fill="#34B233" d="M0 5.33h24v5.34H0z" />
      <path fill="#EA2839" d="M0 10.66h24V16H0z" />
      {star(12, 8.4, 6.4, "#fff")}
    </>
  ),
  id: (
    <>
      <path fill="#fff" d="M0 0h24v16H0z" />
      <path fill="#E70011" d="M0 0h24v8H0z" />
    </>
  ),
};

export function Flag({ code }: { code: Lang }) {
  if (!FLAGS[code]) return null;
  return (
    <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden="true" style={{ flexShrink: 0, overflow: "hidden", borderRadius: 2, boxShadow: "0 0 0 1px rgba(59, 42, 34, 0.18)" }}>
      {FLAGS[code]}
    </svg>
  );
}
