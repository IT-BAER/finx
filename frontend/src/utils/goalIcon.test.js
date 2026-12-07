import { describe, it, expect } from "vitest";
import { contentColorOn, parseGoalIcon } from "./goalIcon";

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

describe("contentColorOn (same rule as the app's ColorHex.needsDarkContent)", () => {
  it("black where white has less than 3:1", () => {
    expect(contentColorOn("#06b6d4")).toBe("#000000");
    expect(contentColorOn("#eab308")).toBe("#000000");
    expect(contentColorOn("#ffffff")).toBe("#000000");
  });
  it("white on dark and mid colors", () => {
    expect(contentColorOn("#8b5cf6")).toBe("#ffffff");
    expect(contentColorOn("#ef4444")).toBe("#ffffff");
    expect(contentColorOn("#000000")).toBe("#ffffff");
  });
  it("upper case hex", () => expect(contentColorOn("#FDE047")).toBe("#000000"));
  it("invalid or missing color stays white", () => {
    expect(contentColorOn(null)).toBe("#ffffff");
    expect(contentColorOn("")).toBe("#ffffff");
    expect(contentColorOn("#fff")).toBe("#ffffff");
    expect(contentColorOn("red")).toBe("#ffffff");
  });
});
