
import { createClient } from "@supabase/supabase-js";
import { SignJWT, jwtVerify } from "jose";
import crypto from "node:crypto";

const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false } }
);

const secret = new TextEncoder().encode(
  process.env.SESSION_SECRET
);

const cookieName = "fuse_session";
const stateCookie = "fuse_oauth_state";
const site = process.env.SITE_URL;

const permissions = {
  Owner: ["dashboard", "assets", "reports", "staff", "users", "logs", "settings"],
  Administrator: ["dashboard", "assets", "reports", "users", "logs", "settings"],
  Moderator: ["dashboard", "assets", "reports", "users", "logs"],
  Support: ["dashboard", "reports", "users"]
};

function cookies(req) {
  return Object.fromEntries(
    (req.headers.cookie || "")
      .split(";")
      .map(v => v.trim())
      .filter(Boolean)
      .map(v => {
        const i = v.indexOf("=");
        return [v.slice(0, i), decodeURIComponent(v.slice(i + 1))];
      })
  );
}

function setCookie(res, name, value, maxAge) {
  const previous = res.getHeader("Set-Cookie") || [];
  const list = Array.isArray(previous) ? previous : [previous];

  list.push(
    `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`
  );

  res.setHeader("Set-Cookie", list);
}

function clearCookie(res, name) {
  setCookie(res, name, "", 0);
}

function json(res, status, data) {
  return res.status(status).json(data);
}

function fail(res, status, message) {
  return json(res, status, { message });
}

function body(req) {
  if (typeof req.body === "string") {
    return JSON.parse(req.body);
  }
  return req.body || {};
}

async function getStaff(discordId, displayName = "") {
  if (discordId === process.env.OWNER_DISCORD_ID) {
    return {
      discordId,
      displayName: displayName || "Owner",
      role: "Owner"
    };
  }

  const { data, error } = await db
    .from("staff")
    .select("discord_id,display_name,role")
    .eq("discord_id", discordId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    discordId: data.discord_id,
    displayName: data.display_name || displayName,
    role: data.role
  };
}

async function getSession(req) {
  const token = cookies(req)[cookieName];
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secret);

    const staff = await getStaff(
      String(payload.sub),
      String(payload.name || "")
    );

    return staff;
  } catch {
    return null;
  }
}

function allowed(staff, permission) {
  return !!staff &&
    permissions[staff.role]?.includes(permission);
}

async function record(staff, action, target, reason = "") {
  const { error } = await db.from("mod_logs").insert({
    staff_name: staff.displayName,
    staff_discord_id: staff.discordId,
    action,
    target: String(target || ""),
    reason
  });

  if (error) throw error;
}

async function discordLogin(req, res) {
  const state = crypto.randomBytes(32).toString("hex");

  setCookie(res, stateCookie, state, 600);

  const url = new URL("https://discord.com/oauth2/authorize");

  url.searchParams.set("client_id", process.env.DISCORD_CLIENT_ID);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", process.env.DISCORD_REDIRECT_URI);
  url.searchParams.set("scope", "identify");
  url.searchParams.set("state", state);

  return res.redirect(url.toString());
}

async function discordCallback(req, res) {
  const query = req.query || {};
  const savedState = cookies(req)[stateCookie];

  clearCookie(res, stateCookie);

  if (
    !query.code ||
    !query.state ||
    !savedState ||
    typeof query.state !== "string" ||
    typeof savedState !== "string" ||
    !crypto.timingSafeEqual(
      Buffer.from(query.state),
      Buffer.from(savedState)
    )
  ) {
    return fail(res, 400, "Invalid OAuth state.");
  }

  const tokenResponse = await fetch(
    "https://discord.com/api/oauth2/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        client_secret: process.env.DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code: query.code,
        redirect_uri: process.env.DISCORD_REDIRECT_URI
      })
    }
  );

  if (!tokenResponse.ok) {
    return fail(res, 401, "Discord authentication failed.");
  }

  const tokenData = await tokenResponse.json();

  const userResponse = await fetch(
    "https://discord.com/api/users/@me",
    {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`
      }
    }
  );

  if (!userResponse.ok) {
    return fail(res, 401, "Unable to verify Discord account.");
  }

  const user = await userResponse.json();

  const staff = await getStaff(user.id, user.global_name || user.username);

  if (!staff) {
    return res.redirect(
      site + "/login.html?error=not_authorised"
    );
  }

  const session = await new SignJWT({
    name: staff.displayName
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);

  setCookie(res, cookieName, session, 604800);

  return res.redirect(site + "/moderation.html");
}

async function requireStaff(req, res) {
  const staff = await getSession(req);

  if (!staff) {
    fail(res, 401, "Staff authentication required.");
    return null;
  }

  return staff;
}

export default async function handler(req, res) {
  try {
    const action = req.query.action;

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }

    if (action === "login" && req.method === "GET") {
      return await discordLogin(req, res);
    }

    if (action === "callback" && req.method === "GET") {
      return await discordCallback(req, res);
    }

    if (action === "logout" && req.method === "POST") {
      clearCookie(res, cookieName);
      return json(res, 200, { success: true });
    }

    // Require a same-origin request for all mutations.
    if (!["GET", "HEAD"].includes(req.method)) {
      const origin = req.headers.origin;

      if (!origin || origin !== site) {
        return fail(res, 403, "Invalid request origin.");
      }
    }

    const staff = await requireStaff(req, res);
    if (!staff) return;

    if (action === "session" && req.method === "GET") {
      return json(res, 200, {
        authorised: true,
        staff
      });
    }

    if (action === "data" && req.method === "GET") {
      const [assets, reports, members, users, logs] =
        await Promise.all([
          db.from("assets").select("*").order("created_at", { ascending: false }),
          db.from("reports").select("*").order("created_at", { ascending: false }),
          db.from("staff").select("*").order("created_at", { ascending: false }),
          db.from("users").select("*").order("created_at", { ascending: false }),
          db.from("mod_logs").select("*").order("created_at", { ascending: false }).limit(100)
        ]);

      for (const result of [assets, reports, members, users, logs]) {
        if (result.error) throw result.error;
      }

      return json(res, 200, {
        assets: (assets.data || []).map(a => ({
          ...a,
          creatorName: a.creator_name
        })),
        reports: (reports.data || []).map(r => ({
          ...r,
          targetName: r.target_name,
          reporterName: r.reporter_name
        })),
        staff: (members.data || []).map(m => ({
          discordId: m.discord_id,
          displayName: m.display_name,
          role: m.role
        })),
        users: (users.data || []).map(u => ({
          ...u,
          discordId: u.discord_id
        })),
        logs: (logs.data || []).map(l => ({
          staffName: l.staff_name,
          action: l.action,
          target: l.target,
          date: l.created_at
        }))
      });
    }

    if (action === "staff" && req.method === "POST") {
      if (staff.role !== "Owner") {
        return fail(res, 403, "Only the Owner can authorise staff.");
      }

      const { discordId, role } = body(req);

      if (!/^\d{17,20}$/.test(discordId || "")) {
        return fail(res, 400, "Invalid Discord ID.");
      }

      if (!["Administrator", "Moderator", "Support"].includes(role)) {
        return fail(res, 400, "Invalid staff role.");
      }

      if (discordId === process.env.OWNER_DISCORD_ID) {
        return fail(res, 400, "The Owner cannot be replaced.");
      }

      const { error } = await db.from("staff").upsert({
        discord_id: discordId,
        role,
        display_name: ""
      });

      if (error) throw error;

      await record(staff, "Authorised staff", discordId, role);

      return json(res, 200, { success: true });
    }

    if (action === "staff-delete" && req.method === "DELETE") {
      if (staff.role !== "Owner") {
        return fail(res, 403, "Only the Owner can remove staff.");
      }

      const id = req.query.id;

      if (!id || id === process.env.OWNER_DISCORD_ID) {
        return fail(res, 400, "Invalid staff ID.");
      }

      const { error } = await db
        .from("staff")
        .delete()
        .eq("discord_id", id);

      if (error) throw error;

      await record(staff, "Removed staff", id);

      return json(res, 200, { success: true });
    }

    if (action === "actions" && req.method === "POST") {
      const { action: type, id, reason } = body(req);

      if (!id || !reason?.trim()) {
        return fail(res, 400, "An ID and reason are required.");
      }

      const operations = {
        approve: ["assets", "approved", "assets"],
        reject: ["assets", "rejected", "assets"],
        resolve: ["reports", "resolved", "reports"],
        dismiss: ["reports", "dismissed", "reports"],
        "suspend-user": ["users", "suspended", "users"]
      };

      const operation = operations[type];

      if (!operation) {
        return fail(res, 400, "Unknown moderation action.");
      }

      const requiredPermission =
        type === "resolve" || type === "dismiss"
          ? "reports"
          : type === "suspend-user"
            ? "users"
            : "assets";

      if (!allowed(staff, requiredPermission)) {
        return fail(res, 403, "Insufficient permissions.");
      }

      const [table, status] = operation;
      const { error } = await db
        .from(table)
        .update({ status })
        .eq("id", id);

      if (error) throw error;

      await record(staff, type, id, reason.trim());

      return json(res, 200, { success: true });
    }

    if (action === "settings" && req.method === "PATCH") {
      if (!allowed(staff, "settings")) {
        return fail(res, 403, "Insufficient permissions.");
      }

      const settings = body(req);

      const { error } = await db
        .from("site_settings")
        .update({
          notifications: settings.notifications,
          submissions: settings.submissions
        })
        .eq("id", 1);

      if (error) throw error;

      await record(staff, "Updated settings", "Site settings");

      return json(res, 200, { success: true });
    }

    return fail(res, 404, "Endpoint not found.");

  } catch (error) {
    console.error("Fuse moderation error:", error);
    return fail(res, 500, "An internal server error occurred.");
  }
}
