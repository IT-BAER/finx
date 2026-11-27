/** One-level tree check. links: Map childId -> parentId for this user. */
function checkMove(links, childId, parentId, exists) {
  if (!exists(childId) || (parentId != null && !exists(parentId))) return { status: 404, code: "CATEGORY_NOT_FOUND" };
  if (parentId == null) return null;
  if (childId === parentId) return { status: 400, code: "CATEGORY_SELF" };
  if (links.has(parentId)) return { status: 400, code: "CATEGORY_DEPTH" };
  for (const p of links.values()) if (p === childId) return { status: 400, code: "CATEGORY_DEPTH" };
  return null;
}
/**
 * Links (child -> parent, one user) after merging category `mergedId` into `keptId`.
 * The kept category's own placement wins; adopted links that would make depth 2 are dropped.
 */
function mergeCategoryLinks(links, mergedId, keptId) {
  const out = new Map(links);
  const mParent = links.get(mergedId);
  const kParent = links.get(keptId) === mergedId ? undefined : links.get(keptId);
  const mChildren = [];
  for (const [child, parent] of links) {
    if (parent === mergedId && child !== keptId) mChildren.push(child);
    if (parent === mergedId) out.delete(child);
  }
  out.delete(mergedId);
  if (kParent === undefined) out.delete(keptId);
  const keptHasChildren = [...out.values()].includes(keptId);
  if (kParent === undefined && mParent !== undefined && mParent !== keptId && !keptHasChildren) {
    out.set(keptId, mParent);
  }
  if (!out.has(keptId)) for (const child of mChildren) out.set(child, keptId);
  return out;
}

module.exports = { checkMove, mergeCategoryLinks };
