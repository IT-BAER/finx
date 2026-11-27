// One-level category tree (spec 4.4): a category is top-level, a parent or a child.
// Categories carry the requester's own `parent_id`; a link to an unknown id is treated as top-level.

const lower = (s) => String(s ?? "").trim().toLowerCase();
const byName = (a, b) => lower(a.name).localeCompare(lower(b.name));

function parentOf(cat, byId) {
  const pid = cat?.parent_id;
  if (pid == null) return null;
  const p = byId.get(Number(pid));
  return p && Number(p.id) !== Number(cat.id) ? p : null;
}

const indexById = (cats) => new Map((cats || []).map((c) => [Number(c.id), c]));

/** Top-level nodes sorted by name, each with its sorted `children`. */
export function buildTree(categories) {
  const cats = categories || [];
  const byId = indexById(cats);
  const top = cats.filter((c) => !parentOf(c, byId)).sort(byName);
  return top.map((p) => ({
    ...p,
    children: cats.filter((c) => parentOf(c, byId)?.id === p.id).sort(byName),
  }));
}

/** "Parent › Child" for a child, the plain name otherwise. */
export function categoryLabel(cat, categories) {
  const p = parentOf(cat, indexById(categories));
  return p ? `${p.name} › ${cat.name}` : cat?.name ?? "";
}

/** Flat select options: each parent followed by its children. */
export function groupedCategoryOptions(categories) {
  const out = [];
  for (const node of buildTree(categories)) {
    out.push({ id: node.id, name: node.name, label: node.name, depth: 0 });
    for (const c of node.children) {
      out.push({ id: c.id, name: c.name, label: `${node.name} › ${c.name}`, depth: 1 });
    }
  }
  return out;
}

/** Selected ids plus the children of every selected parent, as numbers, first occurrence order. */
export function expandCategoryFilter(selectedIds, categories) {
  const byId = indexById(categories);
  const out = [];
  const add = (id) => {
    if (!out.includes(id)) out.push(id);
  };
  for (const raw of selectedIds || []) {
    const id = Number(raw);
    add(id);
    for (const c of categories || []) {
      if (parentOf(c, byId)?.id === id) add(Number(c.id));
    }
  }
  return out;
}

/** Possible parents for `cat`: top-level categories other than itself; none when `cat` has children. */
export function parentChoices(cat, categories) {
  const cats = categories || [];
  const byId = indexById(cats);
  if (cats.some((c) => parentOf(c, byId)?.id === cat.id)) return [];
  return cats.filter((c) => c.id !== cat.id && !parentOf(c, byId)).sort(byName);
}

const byNameLower = (cats) => new Map((cats || []).map((c) => [lower(c.name), c]));

/**
 * Report rows `{name, total}` (category names) rolled up by parent. Rows without a known
 * category pass through. `drillable` = at least one child row went into that parent.
 */
export function rollUpByParent(rows, categories) {
  const byId = indexById(categories);
  const named = byNameLower(categories);
  const acc = new Map();
  for (const r of rows || []) {
    const cat = named.get(lower(r.name));
    const parent = cat ? parentOf(cat, byId) : null;
    const name = parent ? parent.name : cat ? cat.name : r.name;
    const key = lower(name);
    const cur = acc.get(key) || { name, total: 0, drillable: false };
    cur.total += Number(r.total) || 0;
    if (parent) cur.drillable = true;
    acc.set(key, cur);
  }
  return [...acc.values()].sort((a, b) => b.total - a.total);
}

/** Children rows of one parent plus `otherLabel(parentName)` for rows on the parent itself. */
export function drillIntoParent(rows, parentName, categories, otherLabel) {
  const byId = indexById(categories);
  const named = byNameLower(categories);
  const parent = named.get(lower(parentName));
  if (!parent) return [];
  const acc = new Map();
  for (const r of rows || []) {
    const cat = named.get(lower(r.name));
    if (!cat) continue;
    let name;
    if (cat.id === parent.id) name = otherLabel(parent.name);
    else if (parentOf(cat, byId)?.id === parent.id) name = cat.name;
    else continue;
    const cur = acc.get(name) || { name, total: 0, drillable: false };
    cur.total += Number(r.total) || 0;
    acc.set(name, cur);
  }
  return [...acc.values()].sort((a, b) => b.total - a.total);
}
