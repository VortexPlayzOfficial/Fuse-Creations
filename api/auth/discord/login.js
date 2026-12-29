const crypto = require("crypto");

module.exports = (req, res) => {
    const state = crypto.randomBytes(32).toString("hex");

    res.setHeader("Set-Cookie",
        `discord_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`
    );

    const params = new URLSearchParams({
        client_id: process.env.DISCORD_CLIENT_ID,
        redirect_uri: process.env.DISCORD_REDIRECT_URI,
        response_type: "code",
        scope: "identify",
        state
    });

    return res.redirect(
        302,
        `https://discord.com/oauth2/authorize?${params.toString()}`
    );
};