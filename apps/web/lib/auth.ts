import { db, schema } from "@movyebox/db";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";

const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

async function ensureDefaultWatchlist(userId: string) {
  await db.execute(sql`
    INSERT INTO watchlists (user_id, name, is_default)
    SELECT ${userId}, 'Watchlist', true
    WHERE NOT EXISTS (SELECT 1 FROM watchlists WHERE user_id = ${userId} AND is_default)
  `);
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    CredentialsProvider({
      name: "Email",
      credentials: { email: { label: "Email", type: "email" }, password: { label: "Password", type: "password" } },
      async authorize(creds) {
        const email = creds?.email?.trim().toLowerCase();
        if (!email || !creds?.password) return null;
        const [user] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
        if (!user?.passwordHash || user.accountStatus !== "active") return null;
        if (!(await bcrypt.compare(creds.password, user.passwordHash))) return null;
        return { id: user.id, email: user.email, name: user.displayName ?? user.username };
      },
    }),
    ...(googleEnabled
      ? [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! })]
      : []),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      const sub = account.providerAccountId;
      const email = (profile?.email ?? user.email ?? "").toLowerCase();
      if (!email) return false;
      // Link by Google id, else by verified email, else create.
      const [existing] = await db
        .select()
        .from(schema.users)
        .where(sql`${schema.users.googleSub} = ${sub} OR lower(${schema.users.email}) = ${email}`);
      if (existing) {
        if (existing.accountStatus !== "active") return false;
        if (!existing.googleSub) await db.update(schema.users).set({ googleSub: sub }).where(eq(schema.users.id, existing.id));
        user.id = existing.id;
      } else {
        const [created] = await db
          .insert(schema.users)
          .values({ email, googleSub: sub, displayName: user.name ?? null, avatarUrl: user.image ?? null })
          .returning({ id: schema.users.id });
        user.id = created!.id;
        await ensureDefaultWatchlist(created!.id);
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    async session({ session, token }) {
      if (session.user && token.uid) (session.user as { id?: string }).id = token.uid as string;
      return session;
    },
  },
};

export const isGoogleEnabled = () => googleEnabled;

export async function currentUserId(): Promise<string | undefined> {
  const s = await getServerSession(authOptions);
  return (s?.user as { id?: string } | undefined)?.id;
}

export async function registerUser(input: { email: string; password: string; username: string; displayName?: string }) {
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim();
  const clash = await db
    .select({ email: schema.users.email, username: schema.users.username })
    .from(schema.users)
    .where(sql`lower(${schema.users.email}) = ${email} OR lower(${schema.users.username}) = ${username.toLowerCase()}`);
  if (clash.some((c) => c.email.toLowerCase() === email)) return { error: "An account with this email already exists." } as const;
  if (clash.length) return { error: "That username is taken." } as const;
  const passwordHash = await bcrypt.hash(input.password, 12);
  const [user] = await db
    .insert(schema.users)
    .values({ email, username, displayName: input.displayName || username, passwordHash })
    .returning({ id: schema.users.id });
  await ensureDefaultWatchlist(user!.id);
  return { id: user!.id } as const;
}
