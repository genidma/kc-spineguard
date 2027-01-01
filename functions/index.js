const { onRequest } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const express = require("express");
const rateLimit = require("express-rate-limit");
const { buildApp: buildMfaApp } = require("./mfa");
const { getClientIp } = require("./clientIp");

initializeApp();

const FUNCTION_OPTIONS = {
  region: "us-central1",
  memory: "256MiB",
  timeoutSeconds: 15,
  maxInstances: 3,
};

const app = express();

// Trust first proxy hop (Firebase/hosting) so req.ip is derived safely.
app.set("trust proxy", 1);

// Max 8 requests per 15 minutes per IP address
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  message: { error: "Too many requests. Please try again after 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
});

app.use(limiter);

app.post("*splat", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).send({ error: "Unauthorized: Missing token." });
    }

    const idToken = authHeader.split("Bearer ")[1];
    const decodedToken = await getAuth().verifyIdToken(idToken);
    const uid = decodedToken.uid;

    const userIP = getClientIp(req) || req.ip || req.socket.remoteAddress;
    const userAgent = String(req.headers["user-agent"] || "").slice(0, 200);

    // Stored under the user so reads are a cheap, index-free subcollection query.
    await getFirestore().collection("users").doc(uid).collection("security_log").add({
      ipAddress: userIP,
      userAgent,
      timestamp: FieldValue.serverTimestamp(),
    });

    res.status(200).send({ success: true, ipAddress: userIP });
  } catch (error) {
    console.error("Error logging user IP:", error);
    res.status(403).send({ error: "Forbidden: Invalid token validation." });
  }
});

exports.logUserIP = onRequest(FUNCTION_OPTIONS, app);

const mfaApp = buildMfaApp();
exports.mfaApi = onRequest(FUNCTION_OPTIONS, mfaApp);
