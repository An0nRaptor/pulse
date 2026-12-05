import { Router } from "express";
import bcrypt from "bcryptjs";
import User from "../models/User.js";
import { HttpError, requireAuth, route, signToken } from "../lib.js";

const router = Router();

router.post("/register", route(async (req, res) => {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!name || !email || !password) throw new HttpError(400, "Name, email and password are required.");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new HttpError(400, "Please enter a valid email address.");
    if (password.length < 6) throw new HttpError(400, "Password must be at least 6 characters.");
    if (await User.exists({ email })) throw new HttpError(409, "An account with this email already exists.");

    const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
    res.status(201).json({ token: signToken(user), user: user.toPublic() });
}));

router.post("/login", route(async (req, res) => {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const user = await User.findOne({ email });
    // Same message for both cases, so the form can't be used to probe emails.
    if (!user || !(await bcrypt.compare(password, user.password))) {
        throw new HttpError(401, "Incorrect email or password.");
    }
    res.json({ token: signToken(user), user: user.toPublic() });
}));

router.get("/profile", requireAuth, route(async (req, res) => {
    const user = await User.findById(req.userId);
    if (!user) throw new HttpError(401, "Account not found.");
    res.json({ user: user.toPublic() });
}));

export default router;
