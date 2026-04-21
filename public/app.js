const state = {
  requesterSessionId: null,
  requesterVerified: false,
  consentToken: null,
  targetVerified: false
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
    return await response.json();
  } catch (error) {
    return { ok: false, error: "Network error. Please try again." };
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
