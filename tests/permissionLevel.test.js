const { test } = require("node:test");
const assert = require("node:assert/strict");
const { normalizePermissionLevel } = require("../utils/permissionLevel");

// database/init.sql CHECK allows only 'read' and 'read_write'.
test("write levels persist as read_write", () => {
  assert.equal(normalizePermissionLevel("read_write"), "read_write");
  assert.equal(normalizePermissionLevel("readwrite"), "read_write");
  assert.equal(normalizePermissionLevel(" ReadWrite "), "read_write");
});

test("everything else persists as read", () => {
  assert.equal(normalizePermissionLevel("read"), "read");
  assert.equal(normalizePermissionLevel(undefined), "read");
  assert.equal(normalizePermissionLevel("admin"), "read");
});
