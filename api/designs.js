import { createClient } from "@supabase/supabase-js";
import { getSession } from "../lib/session.js";
import { randomUUID } from "node:crypto";

const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY
);

const MAX_SIZE = 20 * 1024 * 1024;

const ALLOWED_TYPES = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "application/zip": "zip"
};

export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed." });
    }

    const user = getSession(req);

    if (!user) {
        return res.status(401).json({ error: "Please log in first." });
    }

    try {
        const { name, fileName, fileType, fileBase64 } = req.body || {};

        if (!name || typeof name !== "string" || name.trim().length > 100) {
            return res.status(400).json({ error: "Enter a design name (up to 100 characters)." });
        }

        if (
            !fileName ||
            typeof fileName !== "string" ||
            !fileType ||
            !ALLOWED_TYPES[fileType] ||
            typeof fileBase64 !== "string"
        ) {
            return res.status(400).json({ error: "Invalid file information." });
        }

        const base64 = fileBase64.replace(/^data:[^;]+;base64,/, "");

        if (!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) {
            return res.status(400).json({ error: "Invalid file data." });
        }

        const buffer = Buffer.from(base64, "base64");

        if (!buffer.length || buffer.length > MAX_SIZE) {
            return res.status(400).json({ error: "File must be between 1 byte and 20 MB." });
        }

        const extension = ALLOWED_TYPES[fileType];
        const safeName = `${randomUUID()}.${extension}`;
        const filePath = `${user.id}/${safeName}`;

        const { error: uploadError } = await supabase.storage
            .from("designs")
            .upload(filePath, buffer, {
                contentType: fileType,
                upsert: false
            });

        if (uploadError) {
            console.error("Storage upload failed:", uploadError.message);
            return res.status(500).json({ error: "Could not upload the file." });
        }

        const { data, error: insertError } = await supabase
            .from("assets")
            .insert({
                name: name.trim(),
                creator_id: user.id,
                creator_name: user.username,
                file_path: filePath,
                file_name: fileName.slice(0, 255),
                type: fileType,
                status: "pending"
            })
            .select("id, name, status, created_at")
            .single();

        if (insertError) {
            await supabase.storage.from("designs").remove([filePath]);
            console.error("Asset insert failed:", insertError.message);
            return res.status(500).json({ error: "Could not save the submission." });
        }

        return res.status(201).json({
            message: "Design submitted for review.",
            asset: data
        });

    } catch (error) {
        console.error("Design upload error:", error);
        return res.status(500).json({ error: "Something went wrong." });
    }
}