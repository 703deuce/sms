import { getPrisma } from "@/lib/server/db";

const SYSTEM_EMAIL = "phone-system@transovo.internal";
const CACHE_TTL_MS = 5 * 60_000;

let cachedInternalUserId: { id: string; at: number } | null = null;
let inflightInternalUserId: Promise<string> | null = null;

/** Single business operator for greenfield Phone (no customer auth). */
export async function resolveInternalUserId(): Promise<string> {
  if (cachedInternalUserId && Date.now() - cachedInternalUserId.at < CACHE_TTL_MS) {
    return cachedInternalUserId.id;
  }
  if (inflightInternalUserId) return inflightInternalUserId;

  const work = (async () => {
    const pinned = process.env.DEV_USER_ID?.trim() || process.env.TRANSOVO_INTERNAL_USER_ID?.trim();
    const prisma = getPrisma();
    if (pinned) {
      const row = await prisma.user.findUnique({ where: { id: pinned }, select: { id: true } });
      if (row) {
        cachedInternalUserId = { id: row.id, at: Date.now() };
        return row.id;
      }
    }

    const existing = await prisma.user.findUnique({
      where: { email: SYSTEM_EMAIL },
      select: { id: true },
    });
    if (existing) {
      cachedInternalUserId = { id: existing.id, at: Date.now() };
      return existing.id;
    }

    const created = await prisma.user.create({
      data: {
        email: SYSTEM_EMAIL,
        name: "Phone Operator",
      },
      select: { id: true },
    });
    cachedInternalUserId = { id: created.id, at: Date.now() };
    return created.id;
  })().finally(() => {
    if (inflightInternalUserId === work) inflightInternalUserId = null;
  });

  inflightInternalUserId = work;
  return work;
}
