
const {
  ROLE_IDS,
  discordRequest,
  getStaffActor,
  canManageRole
} = require("../../lib/staff");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  // Require a same-origin browser request.
  const origin = req.headers.origin;
  const host = req.headers.host;

  if (!origin || !host) {
    return res.status(403).json({ error: "Invalid request origin." });
  }

  try {
    const originUrl = new URL(origin);

    if (originUrl.host !== host) {
      return res.status(403).json({ error: "Invalid request origin." });
    }
  } catch {
    return res.status(403).json({ error: "Invalid request origin." });
  }

  try {
    const actor = await getStaffActor(req);

    if (actor.error) {
      return res.status(actor.status).json({ error: actor.error });
    }

    const { action, userId, role } = req.body || {};

    if (!["assign", "remove"].includes(action)) {
      return res.status(400).json({ error: "Invalid action." });
    }

    if (
      typeof userId !== "string" ||
      !/^\d{17,20}$/.test(userId)
    ) {
      return res.status(400).json({ error: "Invalid Discord user ID." });
    }

    if (!canManageRole(actor, role)) {
      return res.status(403).json({
        error: "You cannot manage that role."
      });
    }

    if (userId === actor.session.id) {
      return res.status(403).json({
        error: "You cannot change your own staff roles."
      });
    }

    const targetResponse = await discordRequest(
      `/guilds/${actor.guildId}/members/${userId}`
    );

    if (targetResponse.status === 404) {
      return res.status(404).json({
        error: "That user is not a member of the server."
      });
    }

    if (!targetResponse.ok) {
      throw new Error(`Discord member lookup failed: ${targetResponse.status}`);
    }

    const target = await targetResponse.json();
    const targetRoles = target.roles || [];

    // Non-owners cannot alter members who hold higher management roles.
    if (!actor.isOwner) {
      const protectedRoles = [
        ROLE_IDS.Owner,
        ROLE_IDS["Staff Manager"],
        ROLE_IDS.Administrator
      ];

      if (targetRoles.some(id => protectedRoles.includes(id))) {
        return res.status(403).json({
          error: "You cannot manage this staff member."
        });
      }
    }

    const roleId = ROLE_IDS[role];

    const alreadyHasRole = targetRoles.includes(roleId);

    if (action === "assign" && alreadyHasRole) {
      return res.status(200).json({
        success: true,
        message: "The user already has this role."
      });
    }

    if (action === "remove" && !alreadyHasRole) {
      return res.status(200).json({
        success: true,
        message: "The user does not have this role."
      });
    }

    const method = action === "assign" ? "PUT" : "DELETE";

    const updateResponse = await discordRequest(
      `/guilds/${actor.guildId}/members/${userId}/roles/${roleId}`,
      { method }
    );

    if (!updateResponse.ok) {
      const details = await updateResponse.text();
      console.error("Discord role update failed:", updateResponse.status, details);

      return res.status(502).json({
        error: "Discord could not update this role. Check the bot's permissions and role hierarchy."
      });
    }

    return res.status(200).json({
      success: true,
      message: action === "assign"
        ? `${role} assigned successfully.`
        : `${role} removed successfully.`
    });

  } catch (error) {
    console.error("Staff role update error:", error.message);

    return res.status(502).json({
      error: "Unable to update the Discord role."
    });
  }
};
