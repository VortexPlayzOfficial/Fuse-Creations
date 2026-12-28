
const express = require("express");
const session = require("express-session");
const crypto = require("crypto");
require("dotenv").config();

const app = express();

app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  }
}));

app.get("/login", (req, res) => {
  res.sendFile(__dirname + "/login.html");
});

// Send user to Discord
app.get("/auth/discord", (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");
  req.session.oauthState = state;

  const params = new URLSearchParams({
    client_id: process.env.DISCORD_CLIENT_ID,
    response_type: "code",
    redirect_uri: process.env.DISCORD_REDIRECT_URI,
    scope: "identify",
    state
  });

  res.redirect(
    "https://discord.com/oauth2/authorize?" + params.toString()
  );
});

// Discord sends user back here
app.get("/auth/discord/callback", async (req, res) => {
  try {
    const { code, state } = req.query;

    if (!code || !state || state !== req.session.oauthState) {
      return res.status(400).send("Invalid authentication request.");
    }

    delete req.session.oauthState;

    // Exchange authorization code for access token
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
      return res.status(401).send("Discord authentication failed.");
    }

    // Get Discord account details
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

    // Create website login session
    req.session.discordUser = {
      id: user.id,
      username: user.username,
      avatar: user.avatar
    };

    res.redirect("/");

  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong.");
  }
});

// Example logged-in homepage
app.get("/", (req, res) => {
  if (!req.session.discordUser) {
    return res.redirect("/login");
  }

  const user = req.session.discordUser;

  res.send(`
    <h1>Welcome, ${user.username}!</h1>
    <p>You are logged in with Discord.</p>
    <a href="/logout">Log out</a>
  `);
});

app.get("/logout", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/login");
  });
});

app.listen(3000, () => {
  console.log("Website running at http://localhost:3000");
});
