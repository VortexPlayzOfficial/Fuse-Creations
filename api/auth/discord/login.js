import crypto from "node:crypto";

export default (req, res) => {
    const clientId = process.env.DISCORD_CLIENT_ID;
    const redirectUri = process.env.DISCORD_REDIRECT_URI;

    if (!clientId || !redirectUri) {
        console.error("Missing Discord OAuth environment variables.");
        return res.status(500).send("Discord login is not configured.");
    }

    const state = crypto.randomBytes(32).toString("hex");

    res.setHeader(
        "Set-Cookie",
        `discord_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`
    );

    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "identify",
        state
    });

    return res.redirect(
        302,
        "https://discord.com/oauth2/authorize?" + params.toString()
    );
};