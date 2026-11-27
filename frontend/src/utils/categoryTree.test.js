import { describe, it, expect } from "vitest";
import {
  buildTree,
  categoryLabel,
  groupedCategoryOptions,
  expandCategoryFilter,
  parentChoices,
  rollUpByParent,
  drillIntoParent,
} from "./categoryTree";

const cats = [
  { id: 1, name: "Food", parent_id: null },
  { id: 2, name: "Groceries", parent_id: 1 },
  { id: 3, name: "Restaurants", parent_id: 1 },
  { id: 4, name: "Car", parent_id: null },
  { id: 5, name: "Orphan", parent_id: 99 },
];

describe("buildTree", () => {
  it("nests children under parents, sorted by name, orphans top-level", () => {
    const tree = buildTree(cats);
    expect(tree.map((n) => n.name)).toEqual(["Car", "Food", "Orphan"]);
    expect(tree[1].children.map((c) => c.name)).toEqual(["Groceries", "Restaurants"]);
    expect(tree[0].children).toEqual([]);
  });
});

describe("categoryLabel", () => {
  it("labels a child Parent › Child and others by name", () => {
    expect(categoryLabel(cats[1], cats)).toBe("Food › Groceries");
    expect(categoryLabel(cats[0], cats)).toBe("Food");
    expect(categoryLabel(cats[4], cats)).toBe("Orphan");
  });
});

describe("groupedCategoryOptions", () => {
  it("lists each parent followed by its children with labels and depth", () => {
    expect(groupedCategoryOptions(cats)).toEqual([
      { id: 4, name: "Car", label: "Car", depth: 0 },
      { id: 1, name: "Food", label: "Food", depth: 0 },
      { id: 2, name: "Groceries", label: "Food › Groceries", depth: 1 },
      { id: 3, name: "Restaurants", label: "Food › Restaurants", depth: 1 },
      { id: 5, name: "Orphan", label: "Orphan", depth: 0 },
    ]);
  });
});

describe("expandCategoryFilter", () => {
  it("adds the children of a selected parent, keeps leaves, dedupes", () => {
    expect(expandCategoryFilter([1], cats)).toEqual([1, 2, 3]);
    expect(expandCategoryFilter([2, 1], cats)).toEqual([2, 1, 3]);
    expect(expandCategoryFilter(["4"], cats)).toEqual([4]);
    expect(expandCategoryFilter([], cats)).toEqual([]);
  });
});

describe("parentChoices", () => {
  it("offers top-level categories other than itself", () => {
    expect(parentChoices(cats[3], cats).map((c) => c.id)).toEqual([1, 5]);
  });

  it("offers nothing for a category that has children", () => {
    expect(parentChoices(cats[0], cats)).toEqual([]);
  });
});

describe("rollUpByParent and drillIntoParent", () => {
  const rows = [
    { name: "Groceries", total: 30 },
    { name: "food", total: 5 },
    { name: "Restaurants", total: 20 },
    { name: "Car", total: 40 },
    { name: "", total: 7 },
    { name: "Unknown", total: 1 },
  ];
  const other = (p) => `${p} other`;

  it("sums children into their parent and marks it drillable", () => {
    expect(rollUpByParent(rows, cats)).toEqual([
      { name: "Food", total: 55, drillable: true },
      { name: "Car", total: 40, drillable: false },
      { name: "", total: 7, drillable: false },
      { name: "Unknown", total: 1, drillable: false },
    ]);
  });

  it("drills into children with an other row for the parent itself", () => {
    expect(drillIntoParent(rows, "Food", cats, other)).toEqual([
      { name: "Groceries", total: 30, drillable: false },
      { name: "Restaurants", total: 20, drillable: false },
      { name: "Food other", total: 5, drillable: false },
    ]);
  });

  it("keeps rows unchanged without a tree", () => {
    const flat = [{ name: "A", total: 1 }];
    expect(rollUpByParent(flat, [])).toEqual([{ name: "A", total: 1, drillable: false }]);
  });
});
