const { z } = require("zod");
const { idSchema } = require("./schemas");

const categoryIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID must be a positive integer").transform(Number),
});

const categoryParentSchema = z.object({
  parent_id: idSchema.nullable(),
});

module.exports = { categoryIdParamSchema, categoryParentSchema };
