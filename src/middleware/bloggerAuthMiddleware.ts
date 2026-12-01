import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../config/database.js";
import { env } from "../config/env.js";
import { AppError } from "./errorHandler.js";

export interface AuthenticatedBloggerContext {
  id: string;
  name: string;
  email: string;
  role: "blogger";
  bio: string;
}

declare global {
  namespace Express {
    interface Request {
      blogger?: AuthenticatedBloggerContext;
    }
  }
}

export const BLOGGER_ACCESS_COOKIE = "moffin_blogger_token";

const readCookie = (
  cookieHeader: string | undefined,
  name: string
): string | null => {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
};

export const extractBloggerToken = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = readCookie(req.headers.cookie, BLOGGER_ACCESS_COOKIE);
  return cookieToken && cookieToken.trim() ? cookieToken.trim() : null;
};

export const authenticateBlogger: RequestHandler = async (req, _res, next) => {
  try {
    const token = extractBloggerToken(req);
    if (!token) {
      throw new AppError(
        "Access denied. Blogger authorization token required.",
        401
      );
    }

    let decoded: { id?: string; role?: string; email?: string };
    try {
      decoded = jwt.verify(token, env.jwtSecret) as {
        id?: string;
        role?: string;
        email?: string;
      };
    } catch {
      throw new AppError("Invalid or expired blogger token.", 401);
    }

    if (!decoded?.id || decoded.role !== "blogger") {
      throw new AppError("Forbidden. Blogger account access required.", 403);
    }

    const blogger = await prisma.bloggerAccount.findUnique({
      where: { id: decoded.id },
      select: {
        id: true,
        name: true,
        email: true,
        bio: true,
        isActive: true,
      },
    });

    if (!blogger) {
      throw new AppError("Blogger account not found.", 404);
    }

    if (!blogger.isActive) {
      throw new AppError(
        "Your blogger account has been suspended by an administrator.",
        403
      );
    }

    req.blogger = {
      id: blogger.id,
      name: blogger.name,
      email: blogger.email,
      bio: blogger.bio,
      role: "blogger",
    };

    next();
  } catch (err) {
    next(err);
  }
};
