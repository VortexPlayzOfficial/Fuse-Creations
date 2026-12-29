module.exports = async (req, res) => {
    try {
        const { code, state, error } = req.query;

        if (error) {
            return res.status(400).send("Discord authorization was cancelled.");
        }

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

        res.setHeader("Set-Cookie",
            "discord_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"
        );

        if (!code || !state || !savedState || state !== savedState) {
            return res.status(400).send("Invalid login request. Please try again.");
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
                    code: code,
                    redirect_uri: process.env.DISCORD_REDIRECT_URI
                })
            }
        );

        const tokens = await tokenResponse.json();

        if (!tokenResponse.ok) {
            console.error("Discord token exchange failed:", tokens);
            return res.status(401).send("Discord login failed.");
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
            return res.status(401).send("Could not retrieve Discord account.");
        }

        const escapeHTML = value =>
            String(value).replace(/[&<>"']/g, char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[char]);

        res.setHeader("Content-Type", "text/html; charset=utf-8");

        return res.status(200).send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Discord Login - Fuse Creations</title>
            </head>
            <body>
                <h1>Successfully logged in!</h1>
                <p>Welcome, ${escapeHTML(user.username)}!</p>
                <p>Discord ID: ${escapeHTML(user.id)}</p>
                <a href="/">Return to Fuse Creations</a>
            </body>
            </html>
        `);

    } catch (err) {
        console.error("OAuth error:", err);
        return res.status(500).send("An unexpected login error occurred.");
    }
};