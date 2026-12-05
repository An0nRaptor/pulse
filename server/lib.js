import mongoose from "mongoose";
import jwt from "jsonwebtoken";

export class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

// Express 4 doesn't forward async errors on its own.
export const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const signToken = user =>
    jwt.sign({ sub: String(user._id) }, process.env.JWT_SECRET, { expiresIn: "7d" });

function readToken(req) {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) return null;
    try {
        return jwt.verify(token, process.env.JWT_SECRET).sub;
    } catch {
        return undefined; // present but invalid
    }
}

export function requireAuth(req, _res, next) {
    const id = readToken(req);
    if (id === null) return next(new HttpError(401, "Please log in first."));
    if (!id) return next(new HttpError(401, "Your session has expired. Please log in again."));
    req.userId = id;
    next();
}

// Public dashboards can be read without an account; a valid token still
// identifies the owner.
export function optionalAuth(req, _res, next) {
    req.userId = readToken(req) || null;
    next();
}

export const isId = id => mongoose.isValidObjectId(id);
export const sameId = (a, b) => String(a?._id ?? a) === String(b?._id ?? b);

export function assertId(id, what = "Item") {
    if (!isId(id)) throw new HttpError(404, `${what} not found.`);
}

// Netlify passes the visitor's IP in its own header.
export const clientIp = req =>
    req.headers["x-nf-client-connection-ip"] || req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.ip || "local";

// Small in-memory limiter. Serverless instances don't share memory, so this
// only slows down bursts; it's not a hard guarantee.
export function rateLimit({ max, windowMs, message, key = clientIp }) {
    const hits = new Map();
    return (req, _res, next) => {
        const now = Date.now();
        const k = key(req);
        const recent = (hits.get(k) || []).filter(t => now - t < windowMs);
        if (recent.length >= max) return next(new HttpError(429, message));
        recent.push(now);
        hits.set(k, recent);
        if (hits.size > 5000) hits.clear();
        next();
    };
}
