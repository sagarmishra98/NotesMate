// server.js
require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 5000;

// ---------- Basic middleware ----------
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend static files (if your front-end files are in project root)
app.use(express.static(path.join(__dirname, "/public")));

// Create uploads dir if missing
const UPLOAD_DIR = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR);

// ---------- MongoDB ----------
const MONGO_URI = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/studymate";
mongoose.connect(MONGO_URI, {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});
const db = mongoose.connection;
db.on("error", (err) => console.error("MongoDB connection error:", err));
db.once("open", () => console.log("Connected to MongoDB"));

// ---------- Mongoose models ----------
const UserSchema = new mongoose.Schema({
  username: { type: String, unique: true, required: true },
  passwordHash: { type: String, required: true },
});
const User = mongoose.model("User", UserSchema);

const PdfSchema = new mongoose.Schema({
  filename: { type: String, required: true },      // stored filename on disk
  originalName: { type: String, required: true },  // uploaded original name
  uploader: { type: String },                      // username (optional)
  uploadDate: { type: Date, default: Date.now },
  size: { type: Number },
  mimeType: { type: String },
  path: { type: String },
});
const Pdf = mongoose.model("Pdf", PdfSchema);

// ---------- Auth helpers ----------
const JWT_SECRET = process.env.JWT_SECRET || "verysecretkey_change_me";

function generateToken(user) {
  const payload = { id: user._id, username: user.username };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "1d" });
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) return res.status(401).json({ message: "No token provided" });
  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer")
    return res.status(401).json({ message: "Invalid token format" });
  const token = parts[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload; // payload.id, payload.username
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

// ---------- Multer storage (disk) ----------
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    // keep unique name
    const safeName = Date.now() + "-" + file.originalname.replace(/\s+/g, "_");
    cb(null, safeName);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    // allow only PDFs
    if (file.mimetype === "application/pdf") cb(null, true);
    else cb(new Error("Only PDF files allowed"), false);
  },
});

// ---------- Auth routes ----------
app.post("/api/auth/register", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ message: "username and password required" });

    const existing = await User.findOne({ username });
    if (existing) return res.status(409).json({ message: "Username already exists" });

    const passwordHash = await bcrypt.hash(password, 10);
    const user = new User({ username, passwordHash });
    await user.save();
    return res.json({ message: "Registered successfully" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ message: "username and password required" });

    const user = await User.findOne({ username });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ message: "Invalid credentials" });

    const token = generateToken(user);
    return res.json({ token, username: user.username });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server error" });
  }
});

// ---------- PDF routes ----------
// static serve of uploads at /pdfs
app.use("/pdfs", express.static(UPLOAD_DIR));

// list PDFs (public)
app.get("/api/pdfs", async (req, res) => {
  try {
    const files = await Pdf.find().sort({ uploadDate: -1 }).lean();
    // return essential fields
    const out = files.map(f => ({
      id: f._id,
      filename: f.filename,
      originalName: f.originalName,
      uploader: f.uploader,
      uploadDate: f.uploadDate,
      size: f.size,
    }));
    res.json(out);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not list PDFs" });
  }
});

// upload PDF (protected)
app.post("/api/pdfs", authMiddleware, upload.single("pdf"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "No file uploaded or invalid type" });

    const doc = new Pdf({
      filename: req.file.filename,
      originalName: req.file.originalname,
      uploader: req.user?.username || "unknown",
      size: req.file.size,
      mimeType: req.file.mimetype,
      path: req.file.path,
    });
    await doc.save();
    res.json({ message: "Uploaded", file: { filename: doc.filename, originalName: doc.originalName } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Upload failed", error: err.message });
  }
});

// optional: delete PDF (protected) - included for completeness
app.delete("/api/pdfs/:id", authMiddleware, async (req, res) => {
  try {
    const id = req.params.id;
    const doc = await Pdf.findById(id);
    if (!doc) return res.status(404).json({ message: "Not found" });

    // remove file from disk
    fs.unlink(doc.path, (unlinkErr) => {
      if (unlinkErr) console.warn("Error unlinking file:", unlinkErr.message);
    });
    await Pdf.deleteOne({ _id: id });
    res.json({ message: "Deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Delete failed" });
  }
});

// fallback: send index.html for SPA (if using frontend from /public)
app.get("*", (req, res) => {
  // if requesting static assets, let express.static handle; otherwise return index.html
  if (req.path.startsWith("/api") || req.path.startsWith("/pdfs") || req.path.startsWith("/uploads")) {
    return res.status(404).json({ message: "Not found" });
  }
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
