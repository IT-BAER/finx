/** One-level tree check. links: Map childId -> parentId for this user. */
function checkMove(links, childId, parentId, exists) {
  if (!exists(childId) || (parentId != null && !exists(parentId))) return { status: 404, code: "CATEGORY_NOT_FOUND" };
  if (parentId == null) return null;
  if (childId === parentId) return { status: 400, code: "CATEGORY_SELF" };
  if (links.has(parentId)) return { status: 400, code: "CATEGORY_DEPTH" };
  for (const p of links.values()) if (p === childId) return { status: 400, code: "CATEGORY_DEPTH" };
  return null;
}
module.exports = { checkMove };
