import NextAuth, { type DefaultSession } from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
  }
}

export const devLoginEnabled =
  process.env.NODE_ENV === "development" && process.env.ENABLE_DEV_LOGIN === "1";

export const googleConfigured = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

const providers: Provider[] = [Google];

if (devLoginEnabled) {
  providers.push(
    Credentials({
      id: "dev",
      name: "Dev login",
      credentials: { email: { label: "Email" }, name: { label: "Name" } },
      authorize: async (c) => {
        const email = String(c?.email ?? "").trim().toLowerCase();
        if (!email) return null;
        return { id: email, email, name: String(c?.name || email.split("@")[0]) };
      },
    }),
  );
}

/** Create or update the app user for this email and accept any pending board invites. */
async function upsertUser(email: string, name?: string | null, image?: string | null) {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const [row] = await db
    .insert(schema.users)
    .values({ email: normalized, name: name ?? null, image: image ?? null })
    .onConflictDoUpdate({
      target: schema.users.email,
      set: { name: name ?? null, image: image ?? null },
    })
    .returning({ id: schema.users.id });

  const invites = await db
    .select({ boardId: schema.boardInvites.boardId })
    .from(schema.boardInvites)
    .where(eq(schema.boardInvites.email, normalized));
  if (invites.length) {
    await db
      .insert(schema.boardMembers)
      .values(invites.map((i) => ({ boardId: i.boardId, userId: row.id, role: "member" as const })))
      .onConflictDoNothing();
    await db.delete(schema.boardInvites).where(eq(schema.boardInvites.email, normalized));
  }
  return row.id;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  trustHost: true,
  callbacks: {
    async jwt({ token, user, trigger }) {
      if ((trigger === "signIn" || trigger === "signUp") && user?.email) {
        token.uid = await upsertUser(user.email, user.name, user.image);
      }
      return token;
    },
    async session({ session, token }) {
      if (token.uid) session.user.id = token.uid as string;
      return session;
    },
  },
});
