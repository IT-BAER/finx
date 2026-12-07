import { describe, it, expect } from "vitest";
import { parseGoalIcon } from "./goalIcon";

const known = { directions_car: [["path", { d: "M0 0" }]] };
const p = (v) => parseGoalIcon(v, known);

describe("parseGoalIcon (same table as the app's IconValueTest)", () => {
  it("legacy key", () => expect(p("savings")).toEqual({ kind: "legacy", emoji: "💰" }));
  it("known material", () => expect(p("mi:directions_car")).toEqual({ kind: "material", name: "directions_car" }));
  it("unknown material", () => expect(p("mi:not_an_icon")).toEqual({ kind: "unknown" }));
  it("single emoji", () => expect(p("🐶")).toEqual({ kind: "emoji", emoji: "🐶" }));
  it("zwj family emoji", () => expect(p("👨‍👩‍👧")).toEqual({ kind: "emoji", emoji: "👨‍👩‍👧" }));
  it("null, empty, blank", () => {
    expect(p(null)).toEqual({ kind: "unknown" });
    expect(p("")).toEqual({ kind: "unknown" });
    expect(p("   ")).toEqual({ kind: "unknown" });
  });
  it("plain ascii word", () => expect(p("car2")).toEqual({ kind: "unknown" }));
  it("other prefix", () => expect(p("em:🐶")).toEqual({ kind: "unknown" }));
  it("50 code points allowed", () => expect(p("😀".repeat(50)).kind).toBe("emoji"));
  it("51 code points rejected", () => expect(p("😀".repeat(51))).toEqual({ kind: "unknown" }));
});
