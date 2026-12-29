
const {
    clearSessionCookie
} = require("../../lib/session");

module.exports = (req, res) => {
    if (req.method !== "POST" && req.method !== "GET") {
        res.setHeader("Allow", "GET, POST");
        return res.status(405).json({
            error: "Method not allowed"
        });
    }

    res.setHeader("Set-Cookie", [
        clearSessionCookie(),
        "discord_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"
    ]);

    if (req.method === "GET") {
        return res.redirect(302, "/");
    }

    return res.status(200).json({
        success: true,
        message: "Logged out successfully."
    });
};
