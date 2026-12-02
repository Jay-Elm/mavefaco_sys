import { z } from "zod";
import { MAX, tooLong } from "./limits";
import { isSafeUrl } from "@/lib/url";
import { requiredString } from "./helpers";

const imageUrlField = z
  .string()
  .trim()
  .max(MAX.url, tooLong("Image URL", MAX.url))
  .nullish()
  .refine((v) => !v || isSafeUrl(v), { message: "Image URL must be a valid URL" });

// POST /api/products — farmer/admin/manager creating a new product.
// Optional details the farmer adds (round 3 of the evaluators' suggestions).
const extras = {
  seasonal: z.boolean().optional(),
  // How long it keeps; blank clears it.
  storageNote: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : v),
    z.string().max(MAX.storageNote, tooLong("How long it keeps", MAX.storageNote)).nullable(),
  ).optional(),
  // The least a customer can order, in the listing's unit; blank clears it.
  minOrder: z.preprocess(
    (v) => (v === "" || v === null ? null : v),
    z.coerce.number().positive("The minimum order must be more than 0").max(100000, "That minimum order is too large").nullable(),
  ).optional(),
};

export const productCreateSchema = z.object({
  name: requiredString(z.string().trim().min(1, "Name is required").max(MAX.productName, tooLong("Name", MAX.productName))),
  // Optional per the create form — no min-length requirement.
  description: z.preprocess((v) => (typeof v === "string" ? v : ""), z.string().trim().max(MAX.productDescription, tooLong("Description", MAX.productDescription))),
  price: z.coerce.number().positive("Price must be greater than 0"),
  stock: z.coerce.number().min(0, "Stock cannot be negative"),
  unit: z.preprocess((v) => (typeof v === "string" && v.trim() ? v : "piece"), z.string().trim().max(MAX.unit, tooLong("Unit", MAX.unit))),
  categoryId: z.coerce.number().int().positive("Valid category is required"),
  imageUrl: imageUrlField,
  // Which crop the listing sells (market demand); blank or null: none.
  cropTypeId: z.preprocess(
    (v) => (v === "" || v === null ? null : v),
    z.coerce.number().int().positive("Choose a crop from the list").nullable(),
  ).optional(),
  // Not a farm crop at all (processed goods, fish...); clears the crop.
  notACrop: z.boolean().optional(),
  ...extras,
});

export type ProductCreateInput = z.infer<typeof productCreateSchema>;

// PATCH /api/products/[id] — farmer editing their own product (partial).
export const productUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(MAX.productName, tooLong("Name", MAX.productName)).optional(),
  description: z.string().trim().max(MAX.productDescription, tooLong("Description", MAX.productDescription)).optional(),
  price: z.coerce.number().positive("Price must be greater than 0").optional(),
  stock: z.coerce.number().min(0, "Stock cannot be negative").optional(),
  unit: z.string().trim().min(1).max(MAX.unit, tooLong("Unit", MAX.unit)).optional(),
  categoryId: z.coerce.number().int().positive("Valid category is required").optional(),
  imageUrl: imageUrlField,
  // Which crop the listing sells (market demand); blank or null: none.
  cropTypeId: z.preprocess(
    (v) => (v === "" || v === null ? null : v),
    z.coerce.number().int().positive("Choose a crop from the list").nullable(),
  ).optional(),
  // Not a farm crop at all (processed goods, fish...); clears the crop.
  notACrop: z.boolean().optional(),
  ...extras,
});

export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;

// PATCH /api/admin/products/[id] — admin/manager approving a pending listing.
// Staff don't edit listings and there is no "revoke": a listing that needs
// fixing is suspended (validators/productSuspension.ts) for its farmer to edit.
export const adminProductUpdateSchema = z.object({
  approved: z.literal(true, { message: "approved must be true" }),
});

export type AdminProductUpdateInput = z.infer<typeof adminProductUpdateSchema>;
