
const {
  discordRequest,
  getStaffActor,
  ROLE_IDS
} = require("../../lib/staff");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const actor = await getStaffActor(req);

    if (actor.error) {
      return res.status(actor.status).json({ error: actor.error });
    }

    const query = String(req.query.q || "").trim();

    if (query.length < 2 || query.length > 50) {
      return res.status(400).json({
        error: "Enter between 2 and 50 characters."
      });
    }

    const response = await discordRequest(
      `/guilds/${actor.guildId}/members/search?query=${encodeURIComponent(query)}&limit=10`
    );

    if (!response.ok) {
      throw new Error(`Discord search failed: ${response.status}`);
    }

    const members = await response.json();

    const results = members.map(member => {
      const user = member.user;
      const roles = Object.keys(ROLE_IDS).filter(role =>
        (member.roles || []).includes(ROLE_IDS[role])
      );

      return {
        id: user.id,
        username: user.global_name || user.username,
        roles
      };
    });

    return res.status(200).json({ results });

  } catch (error) {
    console.error("Staff search error:", error.message);
    return res.status(502).json({
      error: "Unable to search Discord members."
    });
  }
};
