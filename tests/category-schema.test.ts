import assert from "node:assert/strict";
import test from "node:test";
import { categoryNameSchema, categoryIdSchema } from "../src/lib/category-schema";

test("Category names normalize spaces and reject empty, long and hidden-control names", () => {
  assert.equal(categoryNameSchema.parse("  ค่าเดินทาง   รถไฟฟ้า "), "ค่าเดินทาง รถไฟฟ้า");
  for (const name of ["", "  ", "ก".repeat(61), "test\u0000", "test\u200b"]) assert.equal(categoryNameSchema.safeParse(name).success, false);
});
test("Only built-in IDs and valid custom IDs are accepted", () => {
  for (const id of ["FOOD", "FUEL", "DEBT", "SUPPLIES", "CUSTOM_5b928d38-3b49-470e-9c9f-c430164a1234"]) assert.equal(categoryIdSchema.safeParse(id).success, true);
  for (const id of ["", "INVALID", "CUSTOM_foo", "ค่าเดินทาง"]) assert.equal(categoryIdSchema.safeParse(id).success, false);
});
