const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, "public");
const DATA_DIR = path.join(ROOT, "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

ensureStore();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname.startsWith("/api/")) {
      await handleApi(req, res, pathname);
      return;
    }

    serveStatic(pathname, res);
  } catch (error) {
    sendJson(res, 500, { error: "Internal server error", detail: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`Social Finder via Consent running at http://localhost:${PORT}`);
});

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (!fs.existsSync(STORE_PATH)) {
    const initial = {
      otpSessions: [],
      targetOtpSessions: [],
      requests: []
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2));
  }
}

function loadStore() {
  ensureStore();
  return JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
}

function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2));
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large"));
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(pathname, res) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const normalizedPath = path.normalize(safePath).replace(/^(\.\.[/\\])+/, "");
  const target = path.join(PUBLIC_DIR, normalizedPath);

  if (!target.startsWith(PUBLIC_DIR)) {
    sendJson(res, 403, { error: "Forbidden" });
    return;
  }

  fs.readFile(target, (error, data) => {
    if (error) {
      const fallback = path.join(PUBLIC_DIR, "index.html");
      fs.readFile(fallback, (fallbackError, fallbackData) => {
        if (fallbackError) {
          sendJson(res, 404, { error: "Not found" });
          return;
        }
        res.writeHead(200, { "Content-Type": contentTypes[".html"] });
        res.end(fallbackData);
      });
      return;
    }

    const extension = path.extname(target).toLowerCase();
    res.writeHead(200, { "Content-Type": contentTypes[extension] || "application/octet-stream" });
    res.end(data);
  });
}

async function handleApi(req, res, pathname) {
  if (req.method === "GET" && pathname === "/api/health") {
    sendJson(res, 200, { ok: true, service: "social-finder-consent" });
    return;
  }

  if (req.method === "GET" && pathname === "/api/requests") {
    const store = loadStore();
    const requests = [...store.requests]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map(sanitizeRequestForDashboard);
    sendJson(res, 200, { requests });
    return;
  }

  if (req.method === "POST" && pathname === "/api/requester/send-otp") {
    const body = await parseBody(req);
    const requesterName = cleanString(body.requesterName);
    const requesterPhone = cleanString(body.requesterPhone);

    if (!requesterName || !requesterPhone) {
      sendJson(res, 400, { error: "Requester name and phone are required." });
      return;
    }

    const store = loadStore();
    const otp = "431829";
    const session = {
      id: crypto.randomUUID(),
      requesterName,
      requesterPhone,
      code: otp,
      verified: false,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString()
    };

    store.otpSessions = store.otpSessions.filter((item) => item.requesterPhone !== requesterPhone);
    store.otpSessions.push(session);
    saveStore(store);

    sendJson(res, 200, {
      sessionId: session.id,
      expiresAt: session.expiresAt,
      demoOtp: otp,
      message: "OTP sent to requester."
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/requester/verify-otp") {
    const body = await parseBody(req);
    const store = loadStore();
    const session = store.otpSessions.find((item) => item.id === body.sessionId);

    if (!session) {
      sendJson(res, 404, { error: "OTP session not found." });
      return;
    }

    if (new Date(session.expiresAt) < new Date()) {
      sendJson(res, 400, { error: "OTP expired." });
      return;
    }

    if (cleanString(body.code) !== session.code) {
      sendJson(res, 400, { error: "Incorrect OTP code." });
      return;
    }

    session.verified = true;
    saveStore(store);

    sendJson(res, 200, {
      verified: true,
      requester: {
        requesterName: session.requesterName,
        requesterPhone: session.requesterPhone
      }
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/requests") {
    const body = await parseBody(req);
    const targetPhone = cleanString(body.targetPhone);
    const context = cleanString(body.context);
    const channels = Array.isArray(body.channels) ? body.channels.map(cleanString).filter(Boolean) : [];
    const store = loadStore();
    const session = store.otpSessions.find((item) => item.id === body.sessionId);

    if (!session || !session.verified) {
      sendJson(res, 400, { error: "Requester must verify OTP before creating a request." });
      return;
    }

    if (!targetPhone) {
      sendJson(res, 400, { error: "Target phone number is required." });
      return;
    }

    const token = crypto.randomBytes(18).toString("hex");
    const requestId = crypto.randomUUID();
    const newRequest = {
      id: requestId,
      requesterName: session.requesterName,
      requesterPhone: session.requesterPhone,
      targetPhone,
      targetPhoneHash: hashValue(targetPhone),
      context,
      channels: channels.length ? channels : ["sms"],
      status: "Pending",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      consentToken: token,
      targetVerified: false,
      targetOtpCode: null,
      targetOtpExpiresAt: null,
      consentDecisionAt: null,
      sharedProfiles: {},
      auditTrail: [
        stamp("request_created", {
          requesterName: session.requesterName,
          requesterPhone: session.requesterPhone
        })
      ]
    };

    store.requests.push(newRequest);
    saveStore(store);

    sendJson(res, 201, {
      request: sanitizeRequestForDashboard(newRequest),
      consentLink: `/index.html?consent=${token}`
    });
    return;
  }

  const consentMatch = pathname.match(/^\/api\/consent\/([a-f0-9]+)$/);
  const sendOtpMatch = pathname.match(/^\/api\/consent\/([a-f0-9]+)\/send-otp$/);
  const verifyOtpMatch = pathname.match(/^\/api\/consent\/([a-f0-9]+)\/verify-otp$/);
  const decisionMatch = pathname.match(/^\/api\/consent\/([a-f0-9]+)\/decision$/);

  if (req.method === "GET" && consentMatch) {
    const store = loadStore();
    const request = store.requests.find((item) => item.consentToken === consentMatch[1]);

    if (!request) {
      sendJson(res, 404, { error: "Consent request not found." });
      return;
    }

    sendJson(res, 200, {
      request: {
        requesterName: request.requesterName,
        requesterPhoneMasked: maskPhone(request.requesterPhone),
        targetPhoneMasked: maskPhone(request.targetPhone),
        context: request.context,
        channels: request.channels,
        status: request.status,
        expiresAt: request.expiresAt,
        targetVerified: request.targetVerified,
        sharedProfiles: request.sharedProfiles
      }
    });
    return;
  }

  if (req.method === "POST" && sendOtpMatch) {
    const store = loadStore();
    const request = store.requests.find((item) => item.consentToken === sendOtpMatch[1]);

    if (!request) {
      sendJson(res, 404, { error: "Consent request not found." });
      return;
    }

    if (new Date(request.expiresAt) < new Date()) {
      sendJson(res, 400, { error: "Consent link expired." });
      return;
    }

    request.targetOtpCode = "246810";
    request.targetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    request.auditTrail.push(stamp("target_otp_sent", { targetPhone: request.targetPhone }));
    saveStore(store);

    sendJson(res, 200, {
      message: "Target OTP issued.",
      demoOtp: request.targetOtpCode,
      expiresAt: request.targetOtpExpiresAt
    });
    return;
  }

  if (req.method === "POST" && verifyOtpMatch) {
    const body = await parseBody(req);
    const store = loadStore();
    const request = store.requests.find((item) => item.consentToken === verifyOtpMatch[1]);

    if (!request) {
      sendJson(res, 404, { error: "Consent request not found." });
      return;
    }

    if (!request.targetOtpCode || !request.targetOtpExpiresAt) {
      sendJson(res, 400, { error: "Target OTP has not been sent yet." });
      return;
    }

    if (new Date(request.targetOtpExpiresAt) < new Date()) {
      sendJson(res, 400, { error: "Target OTP expired." });
      return;
    }

    if (cleanString(body.code) !== request.targetOtpCode) {
      sendJson(res, 400, { error: "Incorrect target OTP code." });
      return;
    }

    request.targetVerified = true;
    request.auditTrail.push(stamp("target_verified", { targetPhone: request.targetPhone }));
    saveStore(store);

    sendJson(res, 200, { verified: true });
    return;
  }

  if (req.method === "POST" && decisionMatch) {
    const body = await parseBody(req);
    const store = loadStore();
    const request = store.requests.find((item) => item.consentToken === decisionMatch[1]);

    if (!request) {
      sendJson(res, 404, { error: "Consent request not found." });
      return;
    }

    if (!request.targetVerified) {
      sendJson(res, 400, { error: "Target verification is required before a consent decision." });
      return;
    }

    const approved = Boolean(body.approved);
    const sharedProfiles = normalizeProfiles(body.sharedProfiles);
    const targetName = cleanString(body.targetName);

    request.status = approved ? "Approved" : "Declined";
    request.targetName = targetName || "Verified Owner";
    request.sharedProfiles = approved ? sharedProfiles : {};
    request.consentDecisionAt = new Date().toISOString();
    request.auditTrail.push(
      stamp("consent_decision", {
        approved,
        sharedCount: Object.keys(request.sharedProfiles).length
      })
    );
    saveStore(store);

    sendJson(res, 200, { request: sanitizeRequestForDashboard(request) });
    return;
  }

  sendJson(res, 404, { error: "API route not found." });
}

function sanitizeRequestForDashboard(request) {
  return {
    id: request.id,
    requesterName: request.requesterName,
    requesterPhoneMasked: maskPhone(request.requesterPhone),
    targetPhoneMasked: maskPhone(request.targetPhone),
    status: request.status,
    channels: request.channels,
    createdAt: request.createdAt,
    expiresAt: request.expiresAt,
    context: request.context,
    consentLink: `/index.html?consent=${request.consentToken}`,
    sharedProfiles: request.sharedProfiles,
    targetVerified: request.targetVerified
  };
}

function cleanString(value) {
  return typeof value === "string" ? value.trim() : "";
}

function hashValue(value) {
  return crypto.createHash("sha256").update(`social-finder:${value}`).digest("hex");
}

function maskPhone(phone) {
  if (!phone) return "";
  if (phone.length <= 4) return phone;
  return `${phone.slice(0, 3)}••••${phone.slice(-3)}`;
}

function stamp(action, details) {
  return {
    action,
    details,
    at: new Date().toISOString()
  };
}

function normalizeProfiles(profiles) {
  const allowed = ["instagram", "x", "linkedin", "whatsapp", "facebook"];
  return allowed.reduce((acc, key) => {
    const value = cleanString(profiles?.[key]);
    if (value) {
      acc[key] = value;
    }
    return acc;
  }, {});
}
