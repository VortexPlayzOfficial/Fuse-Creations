import { getSession } from "../lib/session.js";

export default function handler(req, res) {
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

    return res.status(200).json({
        loggedIn: true,
        user: {
            id: user.id,
            username: user.username
        }
    });
}