const state = {
  requesterSessionId: null,
  requesterVerified: false,
  consentToken: null,
  targetVerified: false,
  useLocalDemo: false
};

const navToggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelector(".nav-links");
const dashboard = document.getElementById("dashboard");
const otpForm = document.getElementById("otp-form");
const verifyForm = document.getElementById("verify-form");
const requestForm = document.getElementById("request-form");
const otpResult = document.getElementById("otp-result");
const requestResult = document.getElementById("request-result");
const verificationPill = document.getElementById("verification-pill");
const refreshButton = document.getElementById("refresh-dashboard");
const landingView = document.getElementById("landing-view");
const consentView = document.getElementById("consent-view");
const consentSummary = document.getElementById("consent-summary");
const sendTargetOtpButton = document.getElementById("send-target-otp");
const targetOtpResult = document.getElementById("target-otp-result");
const targetVerifyForm = document.getElementById("target-verify-form");
const targetStatusPill = document.getElementById("target-status-pill");
const consentForm = document.getElementById("consent-form");
const decisionResult = document.getElementById("decision-result");
const declineButton = document.getElementById("decline-button");

if (navToggle && navLinks) {
  navToggle.addEventListener("click", () => {
    const expanded = navToggle.getAttribute("aria-expanded") === "true";
    navToggle.setAttribute("aria-expanded", String(!expanded));
    navLinks.classList.toggle("open");
  });
}

otpForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(otpForm);

  const response = await api("/api/requester/send-otp", {
    requesterName: formData.get("requesterName"),
    requesterPhone: formData.get("requesterPhone")
  });

  if (!response.ok) {
    showBox(otpResult, response.error, true);
    return;
  }

  state.requesterSessionId = response.sessionId;
  showBox(
    otpResult,
    `Demo OTP issued: <strong>${response.demoOtp}</strong><br>Expires at ${formatDate(response.expiresAt)}.`,
    false
  );
  verifyForm.classList.remove("hidden");
});

verifyForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(verifyForm);

  const response = await api("/api/requester/verify-otp", {
    sessionId: state.requesterSessionId,
    code: formData.get("code")
  });

  if (!response.ok) {
    showBox(otpResult, response.error, true);
    return;
  }

  state.requesterVerified = true;
  requestForm.classList.remove("hidden");
  verificationPill.textContent = "Requester verified";
  verificationPill.classList.remove("muted");
  showBox(
    otpResult,
    `Requester verified for <strong>${response.requester.requesterName}</strong>. You can now create a consent request.`,
    false
  );
});

requestForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(requestForm);
  const channels = formData.getAll("channels");

  const response = await api("/api/requests", {
    sessionId: state.requesterSessionId,
    targetPhone: formData.get("targetPhone"),
    context: formData.get("context"),
    channels
  });

  if (!response.ok) {
    showBox(requestResult, response.error, true);
    return;
  }

  const fullLink = `${window.location.origin}${response.consentLink}`;
  showBox(
    requestResult,
    `Request created successfully.<br><strong>Consent link:</strong><br><a class="link-box" href="${fullLink}" target="_blank" rel="noreferrer">${fullLink}</a>`,
    false
  );
  requestForm.reset();
  loadDashboard();
});

refreshButton?.addEventListener("click", loadDashboard);

sendTargetOtpButton?.addEventListener("click", async () => {
  const response = await api(`/api/consent/${state.consentToken}/send-otp`, {});

  if (!response.ok) {
    showBox(targetOtpResult, response.error, true);
    return;
  }

  showBox(
    targetOtpResult,
    `Demo target OTP: <strong>${response.demoOtp}</strong><br>Expires at ${formatDate(response.expiresAt)}.`,
    false
  );
  targetVerifyForm.classList.remove("hidden");
});

targetVerifyForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const formData = new FormData(targetVerifyForm);
  const response = await api(`/api/consent/${state.consentToken}/verify-otp`, {
    code: formData.get("code")
  });

  if (!response.ok) {
    showBox(targetOtpResult, response.error, true);
    return;
  }

  state.targetVerified = true;
  targetStatusPill.textContent = "Target verified";
  targetStatusPill.classList.remove("muted");
  consentForm.classList.remove("hidden");
  showBox(targetOtpResult, "Target verification complete. You can now approve or decline.", false);
});

consentForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  await submitConsent(true);
});

declineButton?.addEventListener("click", async () => {
  await submitConsent(false);
});

init();

async function init() {
  const params = new URLSearchParams(window.location.search);
  const consentToken = params.get("consent");
  if (consentToken) {
    state.consentToken = consentToken;
    landingView.classList.add("hidden");
    consentView.classList.remove("hidden");
    await loadConsentSummary();
    return;
  }

  await loadDashboard();
}

async function loadDashboard() {
  if (!dashboard) return;
  dashboard.innerHTML = '<div class="empty-state">Loading requests...</div>';
  const response = await api("/api/requests");

  if (!response.ok) {
    dashboard.innerHTML = `<div class="empty-state">${escapeHtml(response.error)}</div>`;
    return;
  }

  if (!response.requests.length) {
    dashboard.innerHTML = '<div class="empty-state">No requests yet. Create one above to see it here.</div>';
    return;
  }

  dashboard.innerHTML = response.requests.map(renderRequestCard).join("");
}

async function loadConsentSummary() {
  const response = await api(`/api/consent/${state.consentToken}`);
  if (!response.ok) {
    showBox(consentSummary, response.error, true);
    sendTargetOtpButton.disabled = true;
    return;
  }

  const request = response.request;
  state.targetVerified = Boolean(request.targetVerified);
  consentSummary.innerHTML = `
    <p><strong>${escapeHtml(request.requesterName)}</strong> requested your public social links.</p>
    <p>Requester phone: ${escapeHtml(request.requesterPhoneMasked)}</p>
    <p>Target phone: ${escapeHtml(request.targetPhoneMasked)}</p>
    <p>Context: ${escapeHtml(request.context || "No context shared")}</p>
    <p>Status: <strong>${escapeHtml(request.status)}</strong></p>
  `;

  if (request.targetVerified) {
    consentForm.classList.remove("hidden");
    targetStatusPill.textContent = "Target verified";
    targetStatusPill.classList.remove("muted");
  }
}

async function submitConsent(approved) {
  const formData = new FormData(consentForm);
  const payload = {
    approved,
    targetName: formData.get("targetName"),
    sharedProfiles: {
      instagram: formData.get("instagram"),
      x: formData.get("x"),
      linkedin: formData.get("linkedin"),
      whatsapp: formData.get("whatsapp"),
      facebook: formData.get("facebook")
    }
  };

  const response = await api(`/api/consent/${state.consentToken}/decision`, payload);

  if (!response.ok) {
    showBox(decisionResult, response.error, true);
    return;
  }

  const profiles = Object.entries(response.request.sharedProfiles || {});
  const profileMarkup = profiles.length
    ? profiles.map(([platform, value]) => `<p><strong>${escapeHtml(platform)}:</strong> ${escapeHtml(value)}</p>`).join("")
    : "<p>No social profiles were shared.</p>";

  showBox(
    decisionResult,
    `Decision saved as <strong>${escapeHtml(response.request.status)}</strong>.<br>${profileMarkup}`,
    false
  );
  consentForm.classList.add("hidden");
  sendTargetOtpButton.disabled = true;
  targetVerifyForm.classList.add("hidden");
}

async function api(url, body) {
  try {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined
    });

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error("Non-JSON response");
    }

    return await response.json();
  } catch (error) {
    state.useLocalDemo = true;
    return localDemoApi(url, body);
  }
}

function renderRequestCard(request) {
  const sharedProfiles = Object.entries(request.sharedProfiles || {});
  const sharedMarkup = sharedProfiles.length
    ? sharedProfiles.map(([platform, value]) => `<p><strong>${escapeHtml(platform)}:</strong> ${escapeHtml(value)}</p>`).join("")
    : "<p>No profiles shared yet.</p>";

  const fullLink = `${window.location.origin}${request.consentLink}`;
  return `
    <article class="dashboard-card">
      <div class="status-line">
        <h3>${escapeHtml(request.requesterName)} → ${escapeHtml(request.targetPhoneMasked)}</h3>
        <span class="request-status ${escapeHtml(request.status)}">${escapeHtml(request.status)}</span>
      </div>
      <p><strong>Requester:</strong> ${escapeHtml(request.requesterPhoneMasked)}</p>
      <p><strong>Channels:</strong> ${escapeHtml(request.channels.join(", "))}</p>
      <p><strong>Context:</strong> ${escapeHtml(request.context || "No message")}</p>
      <p><strong>Created:</strong> ${formatDate(request.createdAt)}</p>
      <a class="link-box" href="${fullLink}" target="_blank" rel="noreferrer">${fullLink}</a>
      ${sharedMarkup}
    </article>
  `;
}

function showBox(element, message, isError) {
  if (!element) return;
  element.classList.remove("hidden");
  element.style.borderColor = isError ? "rgba(143, 46, 46, 0.28)" : "rgba(22, 92, 87, 0.2)";
  element.innerHTML = `<p>${message}</p>`;
}

function formatDate(value) {
  return new Date(value).toLocaleString();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function localDemoApi(url, body = {}) {
  const store = readLocalStore();

  if (url === "/api/health") {
    return { ok: true, service: "social-finder-consent-local-demo" };
  }

  if (url === "/api/requests") {
    return {
      ok: true,
      requests: [...store.requests]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(sanitizeRequestForDashboard)
    };
  }

  if (url === "/api/requester/send-otp") {
    if (!body.requesterName || !body.requesterPhone) {
      return { ok: false, error: "Requester name and phone are required." };
    }

    const session = {
      id: createId(),
      requesterName: String(body.requesterName).trim(),
      requesterPhone: String(body.requesterPhone).trim(),
      code: "431829",
      verified: false,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString()
    };

    store.otpSessions = store.otpSessions.filter((item) => item.requesterPhone !== session.requesterPhone);
    store.otpSessions.push(session);
    writeLocalStore(store);

    return {
      ok: true,
      sessionId: session.id,
      expiresAt: session.expiresAt,
      demoOtp: session.code,
      message: "OTP sent to requester."
    };
  }

  if (url === "/api/requester/verify-otp") {
    const session = store.otpSessions.find((item) => item.id === body.sessionId);
    if (!session) {
      return { ok: false, error: "OTP session not found." };
    }

    if (String(body.code || "").trim() !== session.code) {
      return { ok: false, error: "Incorrect OTP code." };
    }

    session.verified = true;
    writeLocalStore(store);
    return {
      ok: true,
      verified: true,
      requester: {
        requesterName: session.requesterName,
        requesterPhone: session.requesterPhone
      }
    };
  }

  if (url === "/api/requests" && body.sessionId) {
    const session = store.otpSessions.find((item) => item.id === body.sessionId && item.verified);
    if (!session) {
      return { ok: false, error: "Requester must verify OTP before creating a request." };
    }

    if (!body.targetPhone) {
      return { ok: false, error: "Target phone number is required." };
    }

    const request = {
      id: createId(),
      requesterName: session.requesterName,
      requesterPhone: session.requesterPhone,
      targetPhone: String(body.targetPhone).trim(),
      context: String(body.context || "").trim(),
      channels: Array.isArray(body.channels) && body.channels.length ? body.channels : ["sms"],
      status: "Pending",
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
      consentToken: createToken(),
      targetVerified: false,
      targetOtpCode: null,
      targetOtpExpiresAt: null,
      sharedProfiles: {}
    };

    store.requests.push(request);
    writeLocalStore(store);

    return {
      ok: true,
      request: sanitizeRequestForDashboard(request),
      consentLink: `/index.html?consent=${request.consentToken}`
    };
  }

  const consentMatch = url.match(/^\/api\/consent\/([a-z0-9-]+)$/i);
  const sendOtpMatch = url.match(/^\/api\/consent\/([a-z0-9-]+)\/send-otp$/i);
  const verifyOtpMatch = url.match(/^\/api\/consent\/([a-z0-9-]+)\/verify-otp$/i);
  const decisionMatch = url.match(/^\/api\/consent\/([a-z0-9-]+)\/decision$/i);

  if (consentMatch) {
    const request = store.requests.find((item) => item.consentToken === consentMatch[1]);
    if (!request) {
      return { ok: false, error: "Consent request not found." };
    }

    return {
      ok: true,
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
    };
  }

  if (sendOtpMatch) {
    const request = store.requests.find((item) => item.consentToken === sendOtpMatch[1]);
    if (!request) {
      return { ok: false, error: "Consent request not found." };
    }

    request.targetOtpCode = "246810";
    request.targetOtpExpiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    writeLocalStore(store);
    return {
      ok: true,
      message: "Target OTP issued.",
      demoOtp: request.targetOtpCode,
      expiresAt: request.targetOtpExpiresAt
    };
  }

  if (verifyOtpMatch) {
    const request = store.requests.find((item) => item.consentToken === verifyOtpMatch[1]);
    if (!request) {
      return { ok: false, error: "Consent request not found." };
    }

    if (String(body.code || "").trim() !== request.targetOtpCode) {
      return { ok: false, error: "Incorrect target OTP code." };
    }

    request.targetVerified = true;
    writeLocalStore(store);
    return { ok: true, verified: true };
  }

  if (decisionMatch) {
    const request = store.requests.find((item) => item.consentToken === decisionMatch[1]);
    if (!request) {
      return { ok: false, error: "Consent request not found." };
    }

    if (!request.targetVerified) {
      return { ok: false, error: "Target verification is required before a consent decision." };
    }

    request.status = body.approved ? "Approved" : "Declined";
    request.targetName = String(body.targetName || "").trim() || "Verified Owner";
    request.sharedProfiles = body.approved ? normalizeProfiles(body.sharedProfiles) : {};
    writeLocalStore(store);
    return { ok: true, request: sanitizeRequestForDashboard(request) };
  }

  return { ok: false, error: "Demo route not found." };
}

function readLocalStore() {
  const raw = window.localStorage.getItem("social-finder-consent-store");
  if (!raw) {
    return { otpSessions: [], requests: [] };
  }

  try {
    return JSON.parse(raw);
  } catch {
    return { otpSessions: [], requests: [] };
  }
}

function writeLocalStore(store) {
  window.localStorage.setItem("social-finder-consent-store", JSON.stringify(store));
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

function normalizeProfiles(profiles = {}) {
  const allowed = ["instagram", "x", "linkedin", "whatsapp", "facebook"];
  return allowed.reduce((acc, key) => {
    const value = String(profiles[key] || "").trim();
    if (value) {
      acc[key] = value;
    }
    return acc;
  }, {});
}

function maskPhone(phone) {
  const value = String(phone || "");
  if (value.length <= 4) return value;
  return `${value.slice(0, 3)}••••${value.slice(-3)}`;
}

function createId() {
  return `req_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

function createToken() {
  return `token_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
}
