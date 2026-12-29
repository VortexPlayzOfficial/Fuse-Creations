
const { getSession } = require("./session");

const ROLE_IDS = {
  Owner: "1584754982023078070",
  "Staff Manager": "1584872691968770059",
  Administrator: "1584873696768819222",
  "Senior Mod": "1584873770156556369",
  Moderator: "1584873840637378600",
  "Junior Mod": "1584874031629471896",
  Tester: "1584874102693302313"
};

// Owner is deliberately excluded.
const MANAGEABLE_ROLES = [
  "Staff Manager",
  "Administrator",
  "Senior Mod",
  "Moderator",
  "Junior Mod",
  "Tester"
];

// Non-owners can manage only these lower-level roles.
const LOWER_ROLES = [
  "Senior Mod",
  "Moderator",
  "Junior Mod",
  "Tester"
];

async function discordRequest(path, options = {}) {
  const token = process.env.DISCORD_BOT_TOKEN;

  if (!token) {
    throw new Error("Discord bot configuration is missing.");
  }

  return fetch(`https://discord.com/api/v10${path}`, {
    ...options,
    headers: {
      Authorization: `Bot ${token}`,
      ...(options.headers || {})
    }
  });
}

async function getStaffActor(req) {
  const session = getSession(req);

  if (!session) {
    return { error: "Not logged in.", status: 401 };
  }

  const guildId = process.env.DISCORD_GUILD_ID;
  const ownerId = process.env.DISCORD_OWNER_ID;

  if (!guildId || !ownerId || !process.env.DISCORD_BOT_TOKEN) {
    return { error: "Staff system is not configured.", status: 503 };
  }

  const response = await discordRequest(
    `/guilds/${guildId}/members/${session.id}`
  );

  if (response.status === 404) {
    return { error: "You are not a member of the server.", status: 403 };
  }

  if (!response.ok) {
    throw new Error(`Discord returned ${response.status}.`);
  }

  const member = await response.json();
  const memberRoles = member.roles || [];

  const isOwner =
    session.id === ownerId ||
    memberRoles.includes(ROLE_IDS.Owner);

  const roles = Object.keys(ROLE_IDS).filter(role =>
    memberRoles.includes(ROLE_IDS[role])
  );

  const canManageStaff =
    isOwner ||
    roles.includes("Staff Manager") ||
    roles.includes("Administrator");

  if (!canManageStaff) {
    return { error: "You do not have staff management permission.", status: 403 };
  }

  return {
    session,
    guildId,
    memberRoles,
    roles,
    isOwner
  };
}

function canManageRole(actor, roleName) {
  if (!MANAGEABLE_ROLES.includes(roleName)) {
    return false;
  }

  if (actor.isOwner) {
    return true;
  }

  return LOWER_ROLES.includes(roleName);
}

module.exports = {
  ROLE_IDS,
  MANAGEABLE_ROLES,
  discordRequest,
  getStaffActor,
  canManageRole
};
