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

/** Content color on a goal color: white, or black where white has less than 3:1 contrast (WCAG 1.4.11). */
export function contentColorOn(hex) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex)) return "#ffffff";
  const channel = (i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return 1.05 / (l + 0.05) < 3 ? "#000000" : "#ffffff";
}
