import { CATEGORIES, keysOf } from "@/lib/labels";
import { CategoryIcon } from "./CategoryIcon";

const PATH =
  "M300 160C370 40 560 10 560 160C560 310 370 280 300 160C230 40 40 10 40 160C40 310 230 280 300 160Z";
// An odd number of stops keeps items from meeting where the loop crosses.
const STOPS = 7;

/** Decorative: one item per category, travelling around the loop. */
export function Loop() {
  return (
    <svg className="loop" viewBox="0 0 600 320" aria-hidden="true">
      <path d={PATH} className="loop-road" />
      <path d={PATH} className="loop-line" />
      {keysOf(CATEGORIES).map((category, i) => (
        <g
          key={category}
          className="loop-item"
          style={{ offsetPath: `path("${PATH}")`, animationDelay: `${(-35 * i) / STOPS}s`, offsetDistance: `${(100 * i) / STOPS}%` }}
        >
          <circle r="36" />
          <g transform="translate(-22 -22)">
            <CategoryIcon category={category} size={44} />
          </g>
        </g>
      ))}
    </svg>
  );
}
