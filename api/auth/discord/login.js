const crypto = require("crypto");

module.exports = (req, res) => {
    const state = crypto.randomBytes(32).toString("hex");

    res.setHeader("Set-Cookie",
        `discord_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`
    );

    const params = new URLSearchParams();

    params.set("client_id", process.env.DISCORD_CLIENT_ID);
    params.set("redirect_uri", process.env.DISCORD_REDIRECT_URI);
    params.set("response_type", "code");
    params.set("scope", "identify");
    params.set("state", state);

    const discordURL =
        "https://discord.com/oauth2/authorize?" + params.toString();

    return res.redirect(302, discordURL);
};