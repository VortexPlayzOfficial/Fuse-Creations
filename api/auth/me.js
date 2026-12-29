const { getSession } = require("../../lib/session");

module.exports = (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const user = getSession(req);

    if (!user) {
        return res.status(401).json({
            loggedIn: false
        });
    }

    return res.status(200).json({
        loggedIn: true,
        user: {
            id: user.id,
            username: user.username
        }
    });
};