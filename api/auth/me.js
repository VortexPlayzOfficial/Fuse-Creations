
const { getSession } = require("../../lib/session");

const ROLE_IDS = {
    Owner: "1584754982023078070",
    "Staff Manager": "1584872691968770059",
    Administrator: "1584873696768819222",
    "Senior Mod": "1584873770156556369",
    Moderator: "1584873840637378600",
    "Junior Mod": "1584874031629471896",
    Tester: "1584874102693302313"
};

const ROLE_PRIORITY = [
    "Owner",
    "Staff Manager",
    "Administrator",
    "Senior Mod",
    "Moderator",
    "Junior Mod",
    "Tester"
];

module.exports = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "GET") {
        return res.status(405).json({
            error: "Method not allowed."
        });
    }

    const user = getSession(req);

    if (!user) {
        return res.status(401).json({
            loggedIn: false
        });
    }

    const botToken = process.env.DISCORD_BOT_TOKEN;
    const guildId = process.env.DISCORD_GUILD_ID;
    const ownerId = process.env.DISCORD_OWNER_ID;

    if (!botToken || !guildId || !ownerId) {
        console.error("Discord role-check environment variables are missing.");

        return res.status(200).json({
            loggedIn: true,
            user: {
                id: user.id,
                username: user.username,
                role: "Member",
                roles: [],
                isOwner: false,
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
            `https://discord.com/api/v10/guilds/${guildId}/members/${user.id}`,
            {
                headers: {
                    Authorization: `Bot ${botToken}`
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
                        isOwner: false,
                        permissions: {
                            canAccessStaffPanel: false,
                            canManageStaff: false
                        }
                    }
                });
            }

            throw new Error(
                `Discord API returned status ${response.status}`
            );
        }

        const member = await response.json();
        const discordRoles = member.roles || [];

        const isOwner = user.id === ownerId ||
            discordRoles.includes(ROLE_IDS.Owner);

        const roles = ROLE_PRIORITY.filter(role =>
            discordRoles.includes(ROLE_IDS[role])
        );

        if (isOwner && !roles.includes("Owner")) {
            roles.unshift("Owner");
        }

        const primaryRole = isOwner
            ? "Owner"
            : roles[0] || "Member";

        const canAccessStaffPanel =
            isOwner ||
            roles.some(role => [
                "Staff Manager",
                "Administrator",
                "Senior Mod",
                "Moderator",
                "Junior Mod"
            ].includes(role));

        const canManageStaff =
            isOwner ||
            roles.some(role => [
                "Staff Manager",
                "Administrator"
            ].includes(role));

        return res.status(200).json({
            loggedIn: true,
            user: {
                id: user.id,
                username: user.username,
                role: primaryRole,
                roles,
                isOwner,
                permissions: {
                    canAccessStaffPanel,
                    canManageStaff
                }
            }
        });

    } catch (error) {
        console.error("Discord role check failed:", error.message);

        return res.status(200).json({
            loggedIn: true,
            user: {
                id: user.id,
                username: user.username,
                role: "Member",
                roles: [],
                isOwner: false,
                permissions: {
                    canAccessStaffPanel: false,
                    canManageStaff: false
                },
                roleCheckError: true
            }
        });
    }
};
