import { GOAL_ICON_PATHS } from "./goalIconPaths";

// Same case table as the app's IconValue.parse (finx-mobile core/design icons/IconValue.kt).
export const LEGACY_GOAL_ICONS = {
  savings: "💰",
  vacation: "✈️",
  car: "🚗",
  home: "🏠",
  education: "📚",
  emergency: "🛡️",
  gift: "🎁",
  tech: "💻",
  health: "🏥",
  other: "🎯",
};
export const MATERIAL_PREFIX = "mi:";
export const FALLBACK_EMOJI = "🎯";
// The goals.icon column is VARCHAR(50), which counts code points.
const MAX_CODE_POINTS = 50;
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

export function parseGoalIcon(value, known = GOAL_ICON_PATHS) {
  if (typeof value !== "string" || value.trim() === "") return { kind: "unknown" };
  if ([...value].length > MAX_CODE_POINTS) return { kind: "unknown" };
  if (has(LEGACY_GOAL_ICONS, value)) return { kind: "legacy", emoji: LEGACY_GOAL_ICONS[value] };
  if (value.startsWith(MATERIAL_PREFIX)) {
    const name = value.slice(MATERIAL_PREFIX.length);
    return has(known, name) ? { kind: "material", name } : { kind: "unknown" };
  }
  if (value.includes(":")) return { kind: "unknown" };
  return [...value].some((ch) => ch.codePointAt(0) > 0x7f) ? { kind: "emoji", emoji: value } : { kind: "unknown" };
}
