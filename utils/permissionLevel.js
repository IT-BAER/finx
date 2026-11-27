/** Canonical stored level: the sharing_permissions CHECK accepts only 'read' and 'read_write'. */
const normalizePermissionLevel = (permissionLevel) => {
  const level = String(permissionLevel || "").trim().toLowerCase();
  return level === "readwrite" || level === "read_write" ? "read_write" : "read";
};

module.exports = { normalizePermissionLevel };
