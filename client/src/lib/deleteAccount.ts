import { randomBytes } from "crypto";
import { deletePrivateImages } from "@/lib/privateImages";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { deleteIdImages } from "@/lib/idImageStorage";

const ACTIVE_STATUSES = ["pending", "confirmed", "shipped"];

export const DELETED_USER_NAME = "Deleted user";

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; error: string; status: number };

/**
 * Shared account-deletion logic for both self-service (DELETE /api/users/me)
 * and admin-initiated (DELETE /api/admin/users/[id]) deletion.
 *
 * Deletion anonymizes rather than removes the User row. Other people's
 * records point at it — a customer's order for a farmer's product, the
 * audit log of what a staff member did — and deleting the row used to
 * mean deleting those records with it. Instead:
 *   - personal data goes: name, email, password, MFA, ID image, GCash
 *     details, saved and past delivery addresses, the
 *     user's own reviews, messages and notices, a farmer's plantings, crop
 *     logs and ID submissions, outstanding tokens and backup codes
 *   - shared history stays: orders and order items (on both the buyer's
 *     and the seller's side), audit-log entries, announcements
 *   - a farmer's products are archived, so they leave the shop but past
 *     orders still show what was bought
 * The row keeps its role for context in history and is marked with
 * `deletedAt`; every user-facing list skips such rows.
 *
 * Still blocked while there's an active order on either side.
 */
export async function deleteUserAccount(userId: number): Promise<DeleteAccountResult> {
  const activeOrderCount = await prisma.order.count({
    where: { customerId: userId, status: { in: ACTIVE_STATUSES } },
  });
  if (activeOrderCount > 0) {
    return {
      ok: false,
      status: 409,
      error: `Cannot delete: ${activeOrderCount} active order(s) exist. Wait for them to complete or cancel, then try again.`,
    };
  }

  const productInActiveOrders = await prisma.orderItem.findFirst({
    where: { product: { farmerId: userId }, order: { status: { in: ACTIVE_STATUSES } } },
  });
  if (productInActiveOrders) {
    return {
      ok: false,
      status: 409,
      error: "Cannot delete: products are in active orders. Wait for them to complete, then try again.",
    };
  }

  // A farmer can't leave while they still owe a customer a GCash refund.
  const refundOwed = await prisma.orderItem.findFirst({
    where: { product: { farmerId: userId }, order: { paymentStatus: "refund_due" } },
  });
  if (refundOwed) {
    return {
      ok: false,
      status: 409,
      error: "Cannot delete: a customer is owed a GCash refund. Send it and mark it refunded first.",
    };
  }

  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { deletedAt: true, gcashQrPath: true, idSubmissions: { select: { frontPath: true, backPath: true, selfiePath: true } } },
  });
  if (!target || target.deletedAt) return { ok: false, status: 404, error: "User not found" };

  // Remove the stored government ID images first: once the submissions are
  // deleted nothing would reference the files, so a failed delete would
  // leave them in storage for good.
  const idImages = target.idSubmissions.flatMap((s) => [s.frontPath, s.backPath, s.selfiePath]);
  if (!(await deleteIdImages(idImages))) {
    return {
      ok: false,
      status: 502,
      error: "Couldn't remove the stored ID image. Please try again in a moment.",
    };
  }

  // The same for private photos: those in the conversations being deleted
  // (sent by either side), the customer's own GCash QR and the GCash
  // receipt screenshots they sent with their orders.
  const chatImages = await prisma.message.findMany({
    where: { OR: [{ senderId: userId }, { receiverId: userId }], imagePath: { not: null } },
    select: { imagePath: true },
  });
  const receipts = await prisma.order.findMany({
    where: { customerId: userId, gcashReceiptPath: { not: null } },
    select: { gcashReceiptPath: true },
  });
  if (
    !(await deletePrivateImages([
      target.gcashQrPath,
      ...chatImages.map((m) => m.imagePath),
      ...receipts.map((o) => o.gcashReceiptPath),
    ]))
  ) {
    return {
      ok: false,
      status: 502,
      error: "Couldn't remove the stored photos. Please try again in a moment.",
    };
  }

  // A real bcrypt hash of a secret nobody holds: login can never match it,
  // and it stays a well-formed hash for any code that compares against it.
  const unusablePassword = await bcrypt.hash(randomBytes(32).toString("hex"), 4);
  const now = new Date();

  await prisma.$transaction([
    prisma.review.deleteMany({ where: { customerId: userId } }),
    prisma.message.deleteMany({ where: { OR: [{ senderId: userId }, { receiverId: userId }] } }),
    prisma.notice.deleteMany({ where: { recipientId: userId } }),
    prisma.passwordResetToken.deleteMany({ where: { userId } }),
    prisma.emailVerificationToken.deleteMany({ where: { userId } }),
    prisma.emailChangeToken.deleteMany({ where: { userId } }),
    prisma.totpBackupCode.deleteMany({ where: { userId } }),
    // A farmer's own crop records (their logs go with them).
    prisma.planting.deleteMany({ where: { farmerId: userId } }),
    prisma.idSubmission.deleteMany({ where: { userId } }),
    // Where a customer's orders were delivered, and the GCash account they
    // paid from, are personal; the orders themselves stay.
    prisma.order.updateMany({
      where: { customerId: userId },
      data: { deliveryLat: null, deliveryLng: null, deliveryAddress: null, payerName: null, payerNumber: null, gcashReceiptPath: null },
    }),
    prisma.product.updateMany({ where: { farmerId: userId, archivedAt: null }, data: { archivedAt: now } }),
    prisma.user.update({
      where: { id: userId },
      data: {
        deletedAt: now,
        name: DELETED_USER_NAME,
        // Frees the real address for a future sign-up; the .invalid TLD can
        // never receive mail.
        email: `deleted-user-${userId}@deleted.invalid`,
        password: unusablePassword,
        suspended: true,
        tokenVersion: { increment: 1 },
        verified: false,
        verifiedAt: null,
        verifiedInPersonAt: null,
        emailVerifiedAt: null,
        totpEnabled: false,
        totpSecret: null,
        totpLastStep: null,
        gcashName: null,
        gcashNumber: null,
        gcashQrUrl: null,
        gcashQrPath: null,
        farmLocation: null,
        farmAbout: null,
        deliveryLat: null,
        deliveryLng: null,
        deliveryAddress: null,
        deliveryTown: null,
      },
    }),
  ]);

  return { ok: true };
}
