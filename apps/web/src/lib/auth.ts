import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { getDb } from "@/db/client";
import { operators } from "@/db/schema";

const COOKIE_NAME = "dcos_session";
const SESSION_DAYS = 14;

export type SessionOperator = {
  id: string;
  email: string;
  displayName: string;
};

function sessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set (min 16 chars)");
  }
  return secret;
}

function sign(payload: string) {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function encodeSession(operator: SessionOperator) {
  const body = Buffer.from(
    JSON.stringify({
      ...operator,
      exp: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000,
    }),
  ).toString("base64url");
  return `${body}.${sign(body)}`;
}

function decodeSession(token: string): SessionOperator | null {
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      id: string;
      email: string;
      displayName: string;
      exp: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      id: parsed.id,
      email: parsed.email,
      displayName: parsed.displayName,
    };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<SessionOperator | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return decodeSession(token);
}

export async function requireSession(): Promise<SessionOperator> {
  const session = await getSession();
  if (!session) {
    throw new Error("UNAUTHENTICATED");
  }
  return session;
}

export async function setSessionCookie(operator: SessionOperator) {
  const jar = await cookies();
  jar.set(COOKIE_NAME, encodeSession(operator), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
}

export async function registerOperator(input: {
  email: string;
  displayName: string;
  password: string;
}) {
  const db = getDb();
  const email = input.email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(input.password, 12);
  const [row] = await db
    .insert(operators)
    .values({
      email,
      displayName: input.displayName.trim(),
      passwordHash,
    })
    .returning({
      id: operators.id,
      email: operators.email,
      displayName: operators.displayName,
    });
  return row;
}

export async function authenticateOperator(email: string, password: string) {
  const db = getDb();
  const normalized = email.trim().toLowerCase();
  const [row] = await db.select().from(operators).where(eq(operators.email, normalized)).limit(1);
  if (!row) return null;
  const ok = await bcrypt.compare(password, row.passwordHash);
  if (!ok) return null;
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
  } satisfies SessionOperator;
}
