const { z } = require("zod");
const { idSchema } = require("./schemas");

const bulkCategorySchema = z.object({
  ids: z.array(idSchema).min(1).max(500),
  category_id: idSchema,
});

module.exports = { bulkCategorySchema };
