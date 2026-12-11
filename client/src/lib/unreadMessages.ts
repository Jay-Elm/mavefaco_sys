import { prisma } from "@/lib/prisma";

/** Unread messages to the user, leaving out conversations they removed. */
export async function unreadVisibleMessages(userId: number) {
  const [unread, hides] = await Promise.all([
    prisma.message.findMany({ where: { receiverId: userId, read: false }, select: { senderId: true, createdAt: true } }),
    prisma.conversationHide.findMany({ where: { userId } }),
  ]);
  const hiddenUntil = new Map(hides.map((h) => [h.otherId, h.hiddenAt]));
  return unread.filter((m) => {
    const hidden = hiddenUntil.get(m.senderId);
    return !hidden || m.createdAt > hidden;
  }).length;
}
