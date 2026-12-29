module.exports = async (req, res) => {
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

    if (!code) {
        return res.status(400).send("Missing Discord authorization code.");
    }

    if (!state) {
        return res.status(400).send("Missing OAuth state from Discord.");
    }

    if (!savedState) {
        return res.status(400).send(
            "Cookie missing. Vercel did not receive discord_state."
        );
    }

    if (state !== savedState) {
        return res.status(400).send("OAuth state mismatch.");
    }

    return res.status(200).send(
        "OAuth state verified successfully! Your cookie is working."
    );
};