
const { getSession } = require("../../lib/session");

const ROLE_IDS = {
    owner: "1584754982023078070",
    staffManager: "1584872691968770059",
    administrator: "1584873696768819222",
    seniorMod: "1584873770156556369",
    moderator: "1584873840637378600",
    juniorMod: "1584874031629471896",
    tester: "1584874102693302313"
};

const ROLE_NAMES = {
    [ROLE_IDS.owner]: "Owner",
    [ROLE_IDS.staffManager]: "Staff Manager",
    [ROLE_IDS.administrator]: "Administrator",
    [ROLE_IDS.seniorMod]: "Senior Mod",
    [ROLE_IDS.moderator]: "Moderator",
    [ROLE_IDS.juniorMod]: "Junior Mod",
    [ROLE_IDS.tester]: "Tester"
};

module.exports = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const user = getSession(req);

    if (!user) {
        return res.status(401).json({
            loggedIn: false
        });
    }

    const {
        DISCORD_BOT_TOKEN,
        DISCORD_GUILD_ID,
        DISCORD_OWNER_ID
    } = process.env;

    if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) {
        return res.status(200).json({
            loggedIn: true,
            user: {
                id: user.id,
                username: user.username,
                role: "Member",
                roles: [],
                permissions: {
                    canAccessStaffPanel: false,
                    canManageStaff: false
                },
                roleCheckError: true
            }
        });
    }

    try {
        const response = await fetch(
            `https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/members/${user.id}`,
            {
                headers: {
                    Authorization: `Bot ${DISCORD_BOT_TOKEN}`
                }
            }
        );

        if (!response.ok) {
            if (response.status === 404) {
                return res.status(200).json({
                    loggedIn: true,
                    user: {
                        id: user.id,
                        username: user.username,
                        role: "Member",
                        roles: [],
                        permissions: {
                            canAccessStaffPanel: false,
                            canManageStaff: false
                        }
                    }
                });
            }

            throw new Error("Discord role lookup failed");
        }

        const member = await response.json();
        const memberRoles = member.roles || [];

        const isOwner =
            user.id === DISCORD_OWNER_ID ||
            memberRoles.includes(ROLE_IDS.owner);

        const roles = memberRoles
            .map(id => ROLE_NAMES[id])
            .filter(Boolean);

        let role = "Member";

        const rolePriority = [
            "Owner",
            "Staff Manager",
            "Administrator",
            "Senior Mod",
            "Moderator",
            "Junior Mod",
            "Tester"
        ];

        role = rolePriority.find(name =>
            isOwner ? name === "Owner" : roles.includes(name)
        ) || "Member";

        const isStaff = isOwner || roles.some(name =>
            [
                "Staff Manager",
                "Administrator",
                "Senior Mod",
                "Moderator",
                "Junior Mod"
            ].includes(name)
        );

        const canManageStaff = isOwner ||
            roles.includes("Staff Manager") ||
            roles.includes("Administrator");

        return res.status(200).json({
            loggedIn: true,
            user: {
                id: user.id,
                username: user.username,
                role,
                roles: isOwner ? ["Owner", ...roles.filter(r => r !== "Owner")] : roles,
                isOwner,
                permissions: {
                    canAccessStaffPanel: isStaff,
                    canManageStaff
                }
            }
        });

    } catch (error) {
        console.error("Discord role check failed:", error);

        return res.status(503).json({
            loggedIn: true,
            roleCheckError: true,
            message: "Unable to verify Discord roles right now."
        });
    }
};
