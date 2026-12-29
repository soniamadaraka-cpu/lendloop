import type { ReactNode } from "react";
import type { Category } from "@/lib/labels";

const INK = "var(--ink)";
const SUN = "var(--sun)";
const CORAL = "var(--coral)";

const SHAPES: Record<Category, ReactNode> = {
  "power-tools": (
    <>
      <path fill={CORAL} d="M8 12h24v13H8z" />
      <path fill={INK} d="M32 15h5v7h-5zM37 17h8v3h-8zM12 25h9l-3 15H9z" />
    </>
  ),
  "hand-tools": (
    <>
      <path fill={INK} d="M10 8h22l6 6v4H10z" />
      <path fill={CORAL} d="M20 18h8v24h-8z" />
    </>
  ),
  garden: (
    <>
      <path fill={INK} d="M22 4h4v22h-4zM16 4h16v4H16z" />
      <path fill={CORAL} d="M14 24h20v8c0 6-6 10-10 13-4-3-10-7-10-13z" />
    </>
  ),
  kitchen: (
    <>
      <path fill={CORAL} d="M9 20h30v14a6 6 0 0 1-6 6H15a6 6 0 0 1-6-6z" />
      <path fill={INK} d="M7 14h34v5H7zM21 8h6v6h-6zM3 23h6v5H3zM39 23h6v5h-6z" />
    </>
  ),
  camping: (
    <>
      <path fill={SUN} d="M24 8 44 40H4z" />
      <path fill={INK} d="M24 20 33 40H15z" />
    </>
  ),
  other: (
    <>
      <path fill={SUN} d="M6 16h36v25H6z" />
      <path fill={INK} d="M4 9h40v8H4z" />
      <path fill={CORAL} d="M18 22h12v5H18z" />
    </>
  ),
};

export function CategoryIcon({ category, size = 48 }: { category: Category; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {SHAPES[category]}
    </svg>
  );
}
