const {
    createSessionCookie
} = require("../../../lib/session");

module.exports = async (req, res) => {
    try {
        const { code, state } = req.query;

        const cookies = Object.fromEntries(
            (req.headers.cookie || "")
                .split(";")
                .filter(Boolean)
                .map(cookie => {
                    const i = cookie.indexOf("=");
                    return [
                        cookie.slice(0, i).trim(),
                        decodeURIComponent(cookie.slice(i + 1).trim())
                    ];
                })
        );

        const savedState = cookies.discord_state;

        if (!code || !state || !savedState ||
            state !== savedState) {
            return res.status(400).send(
                "Invalid login request."
            );
        }

        const tokenResponse = await fetch(
            "https://discord.com/api/v10/oauth2/token",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/x-www-form-urlencoded"
                },
                body: new URLSearchParams({
                    client_id: process.env.DISCORD_CLIENT_ID,
                    client_secret: process.env.DISCORD_CLIENT_SECRET,
                    grant_type: "authorization_code",
                    code,
                    redirect_uri: process.env.DISCORD_REDIRECT_URI
                })
            }
        );

        const tokens = await tokenResponse.json();

        if (!tokenResponse.ok || !tokens.access_token) {
            return res.status(401).send(
                "Discord authentication failed."
            );
        }

        const userResponse = await fetch(
            "https://discord.com/api/v10/users/@me",
            {
                headers: {
                    Authorization: `Bearer ${tokens.access_token}`
                }
            }
        );

        const user = await userResponse.json();

        if (!userResponse.ok) {
            return res.status(401).send(
                "Could not retrieve Discord account."
            );
        }

        const sessionCookie = createSessionCookie(user);

        res.setHeader("Set-Cookie", [
            "discord_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0",
            sessionCookie
        ]);

        return res.redirect(302, "/?login=success");

    } catch (error) {
        console.error("Login error:", error);
        return res.status(500).send(
            "Something went wrong during login."
        );
    }
};