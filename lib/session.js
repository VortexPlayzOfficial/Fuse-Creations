const crypto = require("crypto");

const COOKIE_NAME = "fc_session";
const MAX_AGE = 7 * 24 * 60 * 60;

function getSecret() {
    const secret = process.env.SESSION_SECRET;

    if (!secret) {
        throw new Error("SESSION_SECRET is not configured.");
    }

    return secret;
}

function sign(payload) {
    return crypto
        .createHmac("sha256", getSecret())
        .update(payload)
        .digest("base64url");
}

function createSessionCookie(user) {
    const payload = Buffer.from(JSON.stringify({
        id: user.id,
        username: user.username,
        exp: Math.floor(Date.now() / 1000) + MAX_AGE
    })).toString("base64url");

    const signature = sign(payload);

    return `${COOKIE_NAME}=${payload}.${signature}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${MAX_AGE}`;
}

function getCookies(req) {
    return Object.fromEntries(
        (req.headers.cookie || "")
            .split(";")
            .filter(Boolean)
            .map(cookie => {
                const i = cookie.indexOf("=");
                return [
                    cookie.slice(0, i).trim(),
                    decodeURIComponent(cookie.slice(i + 1).trim())
                ];
            })
    );
}

function getSession(req) {
    try {
        const token = getCookies(req)[COOKIE_NAME];

        if (!token) return null;

        const parts = token.split(".");

        if (parts.length !== 2) return null;

        const [payload, signature] = parts;
        const expected = sign(payload);

        const a = Buffer.from(signature);
        const b = Buffer.from(expected);

        if (
            a.length !== b.length ||
            !crypto.timingSafeEqual(a, b)
        ) {
            return null;
        }

        const user = JSON.parse(
            Buffer.from(payload, "base64url").toString()
        );

        if (
            !user.id ||
            !user.username ||
            !Number.isFinite(user.exp) ||
            user.exp <= Date.now() / 1000
        ) {
            return null;
        }

        return {
            id: user.id,
            username: user.username
        };
    } catch {
        return null;
    }
}

function clearSessionCookie() {
    return `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

module.exports = {
    createSessionCookie,
    getSession,
    clearSessionCookie
};