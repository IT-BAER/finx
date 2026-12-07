import { parseGoalIcon, FALLBACK_EMOJI } from "../utils/goalIcon";
import { GOAL_ICON_PATHS } from "../utils/goalIconPaths";

// Renders a stored goal icon: legacy key or emoji as text, "mi:<name>" as a tinted Material glyph.
export default function GoalIcon({ icon, color = "#06b6d4", size = 24, className = "" }) {
  const parsed = parseGoalIcon(icon);
  if (parsed.kind === "material") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={color}
        className={className}
        role="img"
        aria-label={parsed.name}
      >
        {GOAL_ICON_PATHS[parsed.name].map(([tag, attrs], i) =>
          tag === "circle" ? <circle key={i} {...attrs} /> : <path key={i} {...attrs} />,
        )}
      </svg>
    );
  }
  const text = parsed.kind === "unknown" ? FALLBACK_EMOJI : parsed.emoji;
  return (
    <span className={className} role="img" aria-label={typeof icon === "string" ? icon : "goal"}>
      {text}
    </span>
  );
}
