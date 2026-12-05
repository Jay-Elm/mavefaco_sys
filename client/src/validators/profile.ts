import { z } from "zod";
import { MAX, tooLong } from "./limits";
import { requiredString } from "./helpers";

// PATCH /api/users/me accepts a partial update — any subset of these.
export const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(MAX.name, tooLong("Name", MAX.name)).optional(),
  email: z.string().trim().toLowerCase().max(MAX.email, tooLong("Email", MAX.email)).email("Enter a valid email address").optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z.object({
  currentPassword: requiredString(z.string().min(1, "Current password is required").max(MAX.password, tooLong("Password", MAX.password))),
  newPassword: requiredString(z.string().min(12, "New password must be at least 12 characters").max(MAX.newPassword, tooLong("New password", MAX.newPassword))),
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// Changing your email is on its own enough to hijack the account later via
// forgot-password, so it's gated behind re-entering the current password —
// same idea as changePasswordSchema, minus the "set a new one" half.
export const currentPasswordSchema = z.object({
  currentPassword: requiredString(z.string().min(1, "Current password is required").max(MAX.password, tooLong("Password", MAX.password))),
});

// PUT /api/users/me/farm — a farmer's public profile. Empty clears a field.
const optionalText = (field: string, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || null : v ?? null),
    z.string().max(max, tooLong(field, max)).nullable(),
  );

export const farmProfileSchema = z.object({
  location: optionalText("Farm location", MAX.farmLocation),
  about: optionalText("About your farm", MAX.farmAbout),
  // The least a delivery order must come to, in pesos; blank or 0 means none.
  // Optional so an older form that doesn't send it leaves it alone.
  deliveryMinimum: z.preprocess(
    (v) => (v === "" || v === null || v === 0 || v === "0" ? null : v),
    z.coerce.number()
      .positive("The delivery minimum must be more than ₱0")
      .max(100000, "That delivery minimum is too large")
      .refine((n) => Math.round(n * 100) === n * 100, "Use at most two decimal places")
      .nullable(),
  ).optional(),
});
