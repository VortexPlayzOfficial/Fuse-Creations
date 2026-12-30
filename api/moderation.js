
import { createClient } from "@supabase/supabase-js";
import { SignJWT, jwtVerify } from "jose";
import crypto from "node:crypto";

const {
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  DISCORD_REDIRECT_URI,
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SESSION_SECRET,
  OWNER_DISCORD_ID,
  SITE_URL
} = process.env;

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SECRET_KEY
);

const secret = new TextEncoder().encode(SESSION_SECRET);

const COOKIE_NAME = "fuse_staff_session";
const STATE_COOKIE = "fuse_oauth_state";

function cookieOptions(maxAge) {
  return [
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Path=/",
    `Max-Age=${maxAge}`
  ].join("; ");
}

function getCookies(req) {
  const result = {};
  const header = req.headers.cookie || "";

  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;

    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();

    result[key] = decodeURIComponent(value);
  }

  return result;
}

function send(res, status, data) {
  return res.status(status).json(data);
}

function redirect(res, url) {
  res.setHeader("Location", url);
  return res.status(302).end();
}

function safeCompare(a, b) {
  const first = Buffer.from(a || "");
  const second = Buffer.from(b || "");

  return (
    first.length === second.length &&
    crypto.timingSafeEqual(first, second)
  );
}

function checkConfig() {
  const required = [
    DISCORD_CLIENT_ID,
    DISCORD_CLIENT_SECRET,
    DISCORD_REDIRECT_URI,
    SUPABASE_URL,
    SUPABASE_SECRET_KEY,
    SESSION_SECRET,
    OWNER_DISCORD_ID,
    SITE_URL
  ];

  return required.every(Boolean);
}

async function createSession(user) {
  return new SignJWT({
    discordId: user.id,
    username: user.username,
    avatar: user.avatar || null
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(secret);
}

async function getSession(req) {
  const cookies = getCookies(req);
  const token = cookies[COOKIE_NAME];

  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret);
    return payload;
  } catch {
    return null;
  }
}

async function getStaff(discordId) {
  if (discordId === OWNER_DISCORD_ID) {
    return {
      discord_id: discordId,
      role: "owner"
    };
  }

  const { data, error } = await supabase
    .from("staff")
    .select("discord_id, role")
    .eq("discord_id", discordId)
    .maybeSingle();

  if (error) throw error;

  return data;
}

async function requireStaff(req) {
  const session = await getSession(req);

  if (!session) {
    const error = new Error("Not logged in");
    error.status = 401;
    throw error;
  }

  const staff = await getStaff(session.discordId);

  if (!staff) {
    const error = new Error("You are not authorized staff");
    error.status = 403;
    throw error;
  }

  return { session, staff };
}

function requireOwner(staff) {
  if (staff.role !== "owner") {
    const error = new Error("Owner permission required");
    error.status = 403;
    throw error;
  }
}

async function readTable(table) {
  const { data, error } = await supabase
    .from(table)
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;
  return data || [];
}

export default async function handler(req, res) {
  if (!checkConfig()) {
    return send(res, 500, {
      error: "Server environment variables are missing."
    });
  }

  const action = req.query.action;

  try {
    // DISCORD LOGIN
    if (action === "login" && req.method === "GET") {
      const state = crypto.randomBytes(32).toString("hex");

      res.setHeader("Set-Cookie", [
        `${STATE_COOKIE}=${state}; ${cookieOptions(600)}`
      ]);

      const params = new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        redirect_uri: DISCORD_REDIRECT_URI,
        response_type: "code",
        scope: "identify",
        state
      });

      return redirect(
        res,
        `https://discord.com/oauth2/authorize?${params}`
      );
    }

    // DISCORD CALLBACK
    if (action === "callback" && req.method === "GET") {
      const cookies = getCookies(req);
      const code = req.query.code;
      const state = req.query.state;

      if (
        !code ||
        !state ||
        !cookies[STATE_COOKIE] ||
        !safeCompare(state, cookies[STATE_COOKIE])
      ) {
        return send(res, 400, {
          error: "Invalid OAuth state."
        });
      }

      res.setHeader("Set-Cookie", [
        `${STATE_COOKIE}=; ${cookieOptions(0)}`
      ]);

      const tokenResponse = await fetch(
        "https://discord.com/api/oauth2/token",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: new URLSearchParams({
            client_id: DISCORD_CLIENT_ID,
            client_secret: DISCORD_CLIENT_SECRET,
            grant_type: "authorization_code",
            code,
            redirect_uri: DISCORD_REDIRECT_URI
          })
        }
      );

      const tokenData = await tokenResponse.json();

      if (!tokenResponse.ok || !tokenData.access_token) {
        return send(res, 401, {
          error: "Discord authentication failed."
        });
      }

      const userResponse = await fetch(
        "https://discord.com/api/users/@me",
        {
          headers: {
            Authorization: `Bearer ${tokenData.access_token}`
          }
        }
      );

      const user = await userResponse.json();

      if (!userResponse.ok || !user.id) {
        return send(res, 401, {
          error: "Could not retrieve Discord user."
        });
      }

      const staff = await getStaff(user.id);

      if (!staff) {
        return send(res, 403, {
          error: "Your Discord account is not authorized staff."
        });
      }

      const sessionToken = await createSession(user);

      res.setHeader("Set-Cookie", [
        `${COOKIE_NAME}=${sessionToken}; ${cookieOptions(28800)}`
      ]);

      return redirect(res, `${SITE_URL}/moderation.html`);
    }

    // LOGOUT
    if (action === "logout" && req.method === "POST") {
      res.setHeader("Set-Cookie", [
        `${COOKIE_NAME}=; ${cookieOptions(0)}`
      ]);

      return send(res, 200, {
        success: true
      });
    }

    // CHECK SESSION
    if (action === "session" && req.method === "GET") {
      const session = await getSession(req);

      if (!session) {
        return send(res, 401, {
          authenticated: false
        });
      }

      const staff = await getStaff(session.discordId);

      if (!staff) {
        res.setHeader("Set-Cookie", [
          `${COOKIE_NAME}=; ${cookieOptions(0)}`
        ]);

        return send(res, 403, {
          authenticated: false
        });
      }

      return send(res, 200, {
        authenticated: true,
        user: {
          id: session.discordId,
          username: session.username,
          avatar: session.avatar
        },
        staff
      });
    }

    // ALL OTHER ACTIONS REQUIRE STAFF
    const { session, staff } = await requireStaff(req);

    // LOAD MODERATION DASHBOARD
    if (action === "data" && req.method === "GET") {
      const [assets, reports, staffList] = await Promise.all([
        readTable("assets"),
        readTable("reports"),
        readTable("staff")
      ]);

      return send(res, 200, {
        user: {
          id: session.discordId,
          username: session.username
        },
        staff,
        assets,
        reports,
        staffList:
          staff.role === "owner" ? staffList : []
      });
    }

    // ADD STAFF - OWNER ONLY
    if (action === "staff_add" && req.method === "POST") {
      requireOwner(staff);

      const { discord_id, role } = req.body || {};

      const allowedRoles = [
        "admin",
        "moderator"
      ];

      if (
        typeof discord_id !== "string" ||
        !/^\d{17,20}$/.test(discord_id) ||
        !allowedRoles.includes(role)
      ) {
        return send(res, 400, {
          error: "Invalid Discord ID or staff role."
        });
      }

      const { error } = await supabase
        .from("staff")
        .upsert({
          discord_id,
          role
        }, {
          onConflict: "discord_id"
        });

      if (error) throw error;

      return send(res, 200, {
        success: true
      });
    }

    // REMOVE STAFF - OWNER ONLY
    if (action === "staff_remove" && req.method === "POST") {
      requireOwner(staff);

      const { discord_id } = req.body || {};

      if (
        typeof discord_id !== "string" ||
        !/^\d{17,20}$/.test(discord_id) ||
        discord_id === OWNER_DISCORD_ID
      ) {
        return send(res, 400, {
          error: "Invalid Discord ID."
        });
      }

      const { error } = await supabase
        .from("staff")
        .delete()
        .eq("discord_id", discord_id);

      if (error) throw error;

      return send(res, 200, {
        success: true
      });
    }

    // APPROVE OR REJECT ASSET / UPDATE REPORT
    if (action === "moderate" && req.method === "POST") {
      const { type, id, status } = req.body || {};

      const allowed = {
        asset: ["approved", "rejected"],
        report: ["reviewed", "dismissed"]
      };

      if (
        !allowed[type] ||
        !allowed[type].includes(status) ||
        (typeof id !== "string" && typeof id !== "number")
      ) {
        return send(res, 400, {
          error: "Invalid moderation action."
        });
      }

      const table = type === "asset" ? "assets" : "reports";

      const { data, error } = await supabase
        .from(table)
        .update({ status })
        .eq("id", id)
        .select()
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        return send(res, 404, {
          error: "Record not found."
        });
      }

      // Record moderation activity
      await supabase.from("mod_logs").insert({
        moderator_id: session.discordId,
        action: `${type}_${status}`,
        target_id: String(id)
      });

      return send(res, 200, {
        success: true,
        record: data
      });
    }

    return send(res, 404, {
      error: "Unknown API action."
    });

  } catch (error) {
    console.error("Moderation API error:", error);

    return send(
      res,
      error.status || 500,
      {
        error:
          error.status
            ? error.message
            : "An internal server error occurred."
      }
    );
  }
}
