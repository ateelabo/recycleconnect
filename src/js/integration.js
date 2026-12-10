(() => {
  const api = window.RecycleConnectAPI;
  const page = location.pathname.split("/").pop();
  const $ = (id) => document.getElementById(id);
  const session = () => api.session();
  const show = (element, message, error = false) => {
    if (!element) return;
    element.textContent = message;
    element.classList.toggle("text-red-600", error);
  };
  const photoToDataUrl = async (file) => {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.72, 0.58, 0.44, 0.32]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) continue;
      if (blob.size > 70 * 1024) continue;
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read the compressed image."));
        reader.readAsDataURL(blob);
      });
    }
    throw new Error("This photo is too large to send to the backend. Choose a smaller image.");
  };
  const redirectAfterGoogle = async (message, role) => {
    const selectedRole = role || localStorage.getItem("recycleconnect_role") || "";
    if (!selectedRole) {
      location.href = "./role-selection.html";
      return;
    }
    window.startRecycleConnectGoogleSignIn(message, selectedRole);
  };
  const collectorDestination = async () => {
    try {
      const status = await api.collectors.profile();
      return status.registration_status === "APPROVED" && (status.kyc_review_status || status.kyc_status) === "APPROVED"
        ? "./collector-home-dashboard.html" : "./collector-dashboard.html";
    } catch (_) {
      // Account creation/login succeeded; let the verification screen show the API setup error.
      return "./collector-dashboard.html";
    }
  };

  if (page === "auth-choice.html") {
    const role = (new URLSearchParams(location.search).get("role") || "").toUpperCase();
    if (role === "ADMIN") { location.replace("../admin/"); return; }
    const roleLabels = { HOUSEHOLD: "Household", ESTATE: "Estate Manager", COLLECTOR: "Collector" };
    if (!roleLabels[role]) { location.replace("./role-selection.html"); return; }
    const message = $("selected-role");
    if (message) message.textContent = `Continue as ${roleLabels[role]}`;
    const loginLink = $("choice-login");
    const signupLink = $("choice-signup");
    if (loginLink) {
      loginLink.href = "./login.html?role=" + encodeURIComponent(role);
    }
    if (signupLink) {
      signupLink.href = "./signup.html?role=" + encodeURIComponent(role);
    }
    const button = $("google-signin");
    button?.addEventListener("click", (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      redirectAfterGoogle(message, role);
    }, true);
  }

  if (page === "login.html") {
    const role = new URLSearchParams(location.search).get("role") || "";
    if (!role) { location.replace("./role-selection.html"); return; }
    const normalizedRole = role.toUpperCase();
    if (role.toUpperCase() === "ADMIN") { location.replace("../admin/"); return; }
    const roleLabels = { HOUSEHOLD: "Household", ESTATE: "Estate Manager", COLLECTOR: "Collector" };
    if (!roleLabels[normalizedRole]) { location.replace("./role-selection.html"); return; }
    if ($("role-label")) $("role-label").textContent = "Signing in as " + roleLabels[normalizedRole];
    if ($("forgot-password-link")) $("forgot-password-link").href = "./reset-password.html";
    if ($("signup-link") && role) {
      $("signup-link").href = "./signup.html?role=" + encodeURIComponent(role);
    }
    const form = $("login-form");
    form?.addEventListener("submit", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const message = $("login-message");
      try {
        show(message, "Signing in…");
        const result = await api.auth.login($("identity").value.trim(), $("password").value, role);
        if (result.session.role === "COLLECTOR") {
          location.href = await collectorDestination();
          return;
        }
        if (!["HOUSEHOLD", "ESTATE"].includes(result.session.role)) throw new Error("This account role is not supported by the frontend.");
        if (result.is_new_role || !result.session.user?.address) {
          location.href = "./household-onboarding.html?role=" + result.session.role.toLowerCase();
          return;
        }
        location.href = "./household-dashboard.html";
      } catch (error) { show(message, error.message, true); }
    }, true);
    $("google-button")?.addEventListener("click", (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      redirectAfterGoogle($("login-message"), role);
    }, true);
  }

  if (page === "reset-password.html") {
    const token = new URLSearchParams(location.search).get("token") || "";
    const requestForm = $("password-reset-request-form");
    const resetForm = $("password-reset-form");
    const message = $("password-reset-message");
    if (token) {
      requestForm?.classList.add("hidden");
      resetForm?.classList.remove("hidden");
    }
    requestForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = event.currentTarget.querySelector("button[type=submit]");
      submit.disabled = true;
      show(message, "Sending reset link…");
      try {
        const result = await api.auth.requestPasswordReset($("reset-email").value.trim());
        show(message, result.message || "If an eligible account exists, a reset link will be sent.");
        event.currentTarget.reset();
      } catch (error) { show(message, error.message, true); }
      finally { submit.disabled = false; }
    });
    resetForm?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const password = $("reset-new-password").value;
      if (password !== $("reset-confirm-password").value) {
        show(message, "The new passwords do not match.", true); return;
      }
      if (password.length < 8 || password.length > 128) {
        show(message, "Use a password between 8 and 128 characters.", true); return;
      }
      const submit = event.currentTarget.querySelector("button[type=submit]");
      submit.disabled = true;
      show(message, "Saving your new password…");
      try {
        await api.auth.resetPassword(token, password);
        event.currentTarget.reset();
        event.currentTarget.classList.add("hidden");
        show(message, "Your password was reset. You can now sign in.");
        const link = $("password-reset-login");
        if (link) link.classList.remove("hidden");
      } catch (error) { show(message, error.message, true); }
      finally { submit.disabled = false; }
    });
  }

  if (page === "signup.html") {
    const params = new URLSearchParams(location.search);
    const role = params.get("role") || "";
    const normalizedRole = role.toUpperCase();
    const roleLabels = { HOUSEHOLD: "Household", ESTATE: "Estate Manager", COLLECTOR: "Collector" };
    if (normalizedRole === "ADMIN") { location.replace("../admin/"); return; }
    if (!roleLabels[normalizedRole]) {
      location.replace("./role-selection.html");
      return;
    }
    if ($("role-label")) $("role-label").textContent = "Creating a " + roleLabels[normalizedRole] + " account";
    const loginLink = $("login-link");
    if (loginLink) loginLink.href = "./login.html?role=" + encodeURIComponent(role);
    const form = $("signup-form");
    form?.addEventListener("submit", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const message = $("signup-message");
      const password = $("password").value;
      if (password !== $("confirm-password").value) {
        show(message, "The passwords do not match.", true);
        return;
      }
      if (password.length < 8) {
        show(message, "Use a password with at least 8 characters.", true);
        return;
      }
      try {
        show(message, "Creating your account…");
        const result = await api.auth.signup({
          full_name: $("fullname").value.trim(),
          email: $("email").value.trim(),
          phone: $("phone").value.trim(),
          password,
          role: role.toUpperCase()
        });
        if (result.session.role === "COLLECTOR") {
          location.href = await collectorDestination();
          return;
        }
        location.href = "./household-onboarding.html?role=" + result.session.role.toLowerCase();
      } catch (error) { show(message, error.message, true); }
    }, true);
    $("google-signup")?.addEventListener("click", () => redirectAfterGoogle($("signup-message"), role));
  }

  if (page === "household-onboarding.html") {
    const params = new URLSearchParams(location.search);
    const role = (params.get("role") || localStorage.getItem("recycleconnect_role") || "household").toLowerCase();
    const backLink = document.querySelector('header a[aria-label="Go back"]');
    if (backLink) backLink.href = "./auth-choice.html?role=" + encodeURIComponent(role);
    const form = $("onboarding-form");
    const message = $("form-message");
    const locationMessage = $("location-message");
    const addressIsComplete = () => Boolean($("street")?.value.trim() && $("city")?.value.trim());
    const clearAddressPrompts = () => {
      if (addressIsComplete() && locationMessage) {
        locationMessage.textContent = "";
        locationMessage.classList.add("hidden");
      }
      if (addressIsComplete() && message && /address|street|city/i.test(message.textContent)) {
        show(message, "");
      }
    };
    ["street", "city"].forEach((id) => $(id)?.addEventListener("input", clearAddressPrompts));
    $("estate-name")?.addEventListener("input", () => {
      if (role === "estate" && $("estate-name").value.trim() && /estate/i.test(message?.textContent || "")) show(message, "");
    });
    form?.addEventListener("submit", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!session().authenticated) { show(message, "Sign in before saving your pickup address.", true); return; }
      const interval = document.querySelector('input[name="interval"]:checked');
      if (!interval) { show(message, "Please choose a collection interval.", true); return; }
      const street = $("street").value.trim();
      const city = $("city").value.trim();
      if (!street || !city) { show(message, "Enter your street address and city.", true); return; }
      if (role === "estate" && !$("estate-name").value.trim()) { show(message, "Enter your estate name.", true); return; }
      const landmark = $("landmark").value.trim();
      const position = JSON.parse(localStorage.getItem("recycleconnect_coordinates") || "null");
      const address = [street, city, landmark].filter(Boolean).join(", ");
      const profile = {
        fullName: session().name || "", email: session().email || "", role,
        street, city, landmark, postalCode: $("postal-code").value.trim(),
        interval: interval.value, address
      };
      try {
        show(message, "Saving your address…");
        await api.users.onboarding({
          full_name: profile.fullName, address, phone: session().user?.phone || null,
          pickup_interval: role === "estate" || interval.value === "weekly" ? "WEEKLY" : "BIWEEKLY",
          usual_materials: ["PET", "CANS", "CARTONS", "GLASS"],
          lat: position?.lat ?? null, lng: position?.lng ?? null
        });
        localStorage.setItem("recycleconnect_profile", JSON.stringify(profile));
        show(message, "Address and pickup schedule saved.");
        location.href = "./household-dashboard.html";
      } catch (error) { show(message, error.message, true); }
    }, true);
    $("location-button")?.addEventListener("click", (event) => {
      event.stopImmediatePropagation();
      const status = $("location-status");
      if (!navigator.geolocation) {
        if (locationMessage) {
          locationMessage.textContent = "Location is not supported by this browser. Please enter your address manually.";
          locationMessage.classList.remove("hidden");
        }
        return;
      }
      if (status) status.textContent = "Locating...";
      if (locationMessage) {
        locationMessage.textContent = "Please allow location access when your browser asks.";
        locationMessage.classList.remove("hidden");
      }
      navigator.geolocation.getCurrentPosition((pos) => {
        localStorage.setItem("recycleconnect_coordinates", JSON.stringify({
          lat: pos.coords.latitude, lng: pos.coords.longitude
        }));
        if (status) status.textContent = "Detected";
        if (locationMessage) locationMessage.textContent = "Location detected. Please enter your street address and city below.";
      }, (error) => {
        if (status) status.textContent = "Try Again";
        if (locationMessage) {
          locationMessage.textContent = error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. You can still enter your address manually."
            : "Unable to detect your location. Please enter your address manually.";
        }
      }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    }, true);
  }

  if (page === "household-dashboard.html") {
    if ($("wallet-balance")) $("wallet-balance").textContent = "Loading…";
    if ($("wallet-points")) $("wallet-points").textContent = "Loading account…";
    if ($("history-list")) $("history-list").textContent = "Loading pickup activity…";
    const initialRatesTitle = Array.from(document.querySelectorAll("h2")).find((h) => h.textContent.trim() === "Material Rate Card");
    const initialRates = initialRatesTitle?.closest("section")?.querySelector(".mt-5.grid");
    if (initialRates) initialRates.replaceChildren();
    const initialRateBadge = initialRatesTitle?.parentElement?.querySelector("span");
    if (initialRateBadge) initialRateBadge.textContent = "LOADING";
    if ($("rate-source-note")) $("rate-source-note").textContent = "Current material rates are loading from the Recycle Connect system.";
    const earliestPickup = new Date();
    earliestPickup.setDate(earliestPickup.getDate() + 1);
    const earliestLocal = new Date(earliestPickup.getTime() - earliestPickup.getTimezoneOffset() * 60000);
    if ($("oneoff-date")) $("oneoff-date").min = earliestLocal.toISOString().slice(0, 10);
    const oneoffSection = $("oneoff-section");
    const photoInput = $("oneoff-photo");
    const photoPreview = $("photo-preview");
    let selectedPhotoUrl = null;
    $("open-oneoff")?.addEventListener("click", () => {
      oneoffSection?.classList.remove("hidden");
      oneoffSection?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    $("close-oneoff")?.addEventListener("click", () => {
      oneoffSection?.classList.add("hidden");
      if (photoPreview) photoPreview.classList.add("hidden");
      if (selectedPhotoUrl) URL.revokeObjectURL(selectedPhotoUrl);
      selectedPhotoUrl = null;
      if (photoInput) photoInput.value = "";
    });
    photoInput?.addEventListener("change", () => {
      if (selectedPhotoUrl) URL.revokeObjectURL(selectedPhotoUrl);
      selectedPhotoUrl = null;
      const file = photoInput.files?.[0];
      if (!file) { photoPreview?.classList.add("hidden"); return; }
      if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
        photoInput.value = "";
        photoPreview?.classList.add("hidden");
        show($("oneoff-message"), "Choose a JPEG, PNG, or WebP photo.", true);
        return;
      }
      selectedPhotoUrl = URL.createObjectURL(file);
      if (photoPreview) { photoPreview.src = selectedPhotoUrl; photoPreview.classList.remove("hidden"); }
    });
    const statusText = (status) => ({
      SCHEDULED: "Scheduled", EN_ROUTE: "Collector en route", ARRIVED: "Collector arrived",
      COMPLETED: "Completed", DISPUTED: "Disputed", SKIPPED: "Skipped"
    }[status] || status || "No pickup scheduled");
    let dashboard = null;
    const renderDashboard = async () => {
      if (!session().authenticated) { location.replace("./login.html"); return; }
      try {
        const [liveDashboard, liveProfile] = await Promise.all([
          api.pickups.dashboard(), api.users.getProfile().catch(() => ({ user: null }))
        ]);
        dashboard = liveDashboard;
        const user = liveProfile.user || {};
        const name = user.full_name || session().name || "Member";
        const current = session();
        current.name = name;
        current.user = { ...(current.user || {}), ...user };
        localStorage.setItem("recycleconnect_session", JSON.stringify(current));
        if ($("greeting-name")) $("greeting-name").textContent = name.split(" ")[0];
        if ($("header-name")) $("header-name").textContent = name;
        if ($("header-role")) $("header-role").textContent = user.role === "ESTATE" ? "Estate Account" : "Household Account";
        if ($("avatar")) $("avatar").textContent = name.charAt(0).toUpperCase();
        if ($("pickup-address")) $("pickup-address").textContent = user.address || "Add your pickup address.";
        if ($("wallet-balance")) $("wallet-balance").textContent = dashboard.wallet_balance_formatted || "₦" + Number(dashboard.wallet_balance || 0).toLocaleString("en-NG");
        if ($("wallet-points")) $("wallet-points").textContent = Number(dashboard.points_balance ?? dashboard.wallet_balance ?? 0).toLocaleString("en-NG") + " Points";
        if ($("pickup-status")) $("pickup-status").textContent = statusText(dashboard.next_pickup?.status);
        const assignedCollector = dashboard.next_pickup?.collector_name;
        const collectorBadge = dashboard.next_pickup?.collector_badge_id;
        if ($("assigned-collector-name")) $("assigned-collector-name").textContent = assignedCollector || "Awaiting assignment";
        if ($("assigned-collector-id")) $("assigned-collector-id").textContent = "Collector ID: " + (collectorBadge || "Pending");
        if ($("collector-verified-badge")) {
          $("collector-verified-badge").hidden = !collectorBadge;
          $("collector-verified-badge").textContent = collectorBadge ? "Verified" : "Not assigned";
        }
        if ($("collector-identity-status")) {
          $("collector-identity-status").textContent = collectorBadge ? "● Identity verified" : "● Verification pending";
          $("collector-identity-status").classList.toggle("text-green-700", Boolean(collectorBadge));
          $("collector-identity-status").classList.toggle("text-amber-700", !collectorBadge);
        }
        if ($("collector-assignment-note")) $("collector-assignment-note").textContent = assignedCollector
          ? "Assignment provided by live dispatch."
          : "No collector has been assigned to this pickup yet.";
        if (dashboard.next_pickup) {
          const date = new Date(dashboard.next_pickup.scheduled_date);
          if ($("pickup-time")) $("pickup-time").textContent = date.toLocaleString("en-NG", { weekday: "long", hour: "numeric", minute: "2-digit" });
          if ($("collector-pickup-day")) $("collector-pickup-day").textContent = date.toLocaleDateString("en-NG", { weekday: "long" });
          if ($("collector-pickup-time")) $("collector-pickup-time").textContent = date.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" });
          const skip = $("cancel-pickup");
          if (skip) {
            skip.textContent = "Skip This Pickup";
            skip.disabled = dashboard.next_pickup.status !== "SCHEDULED";
          }
        } else {
          if ($("pickup-time")) $("pickup-time").textContent = "No pickup scheduled";
          if ($("collector-pickup-day")) $("collector-pickup-day").textContent = "—";
          if ($("collector-pickup-time")) $("collector-pickup-time").textContent = "—";
        }
        const ratesTitle = Array.from(document.querySelectorAll("h2")).find((h) => h.textContent.trim() === "Material Rate Card");
        const rateGrid = ratesTitle?.closest("section")?.querySelector(".mt-5.grid");
        if (rateGrid) {
          rateGrid.replaceChildren();
          const icons = { PET: "🧴", CANS: "🥫", CARTONS: "📦", GLASS: "🍾" };
          (dashboard.rates || []).forEach((rate) => {
            const card = document.createElement("div");
            card.className = "rounded-xl bg-green-50 p-4";
            const icon = document.createElement("span"); icon.className = "text-3xl"; icon.textContent = icons[rate.material] || "♻️";
            const label = document.createElement("p"); label.className = "mt-3 text-sm font-semibold"; label.textContent = rate.material;
            const amount = document.createElement("p"); amount.className = "mt-2 text-lg font-bold text-green-700";
            amount.textContent = "₦" + Number(rate.rate_per_kg).toLocaleString("en-NG") + "/kg";
            card.append(icon, label, amount); rateGrid.appendChild(card);
          });
          const rateBadge = ratesTitle.parentElement.querySelector("span");
          if (rateBadge) rateBadge.textContent = dashboard.rates?.length ? "LIVE RATES" : "NO RATES";
          if ($("rate-source-note")) $("rate-source-note").textContent = dashboard.rates?.length
            ? "Live rates set by the Recycle Connect admin system."
            : "No material rates are currently available.";
        }
        const history = $("history-list");
        if (history) {
          history.replaceChildren();
          (dashboard.history || []).forEach((item) => {
            const row = document.createElement("div"); row.className = "flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-4";
            const title = document.createElement("span"); title.textContent = (item.pickup_type === "ONE_OFF" ? "One-off" : "Recurring") + " · " + new Date(item.scheduled_date).toLocaleDateString("en-NG");
            const state = document.createElement("span"); state.className = "text-xs font-semibold text-green-700";
            state.textContent = statusText(item.status) + (item.total_payout ? " · ₦" + Number(item.total_payout).toLocaleString("en-NG") : "");
            row.append(title, state); history.appendChild(row);
          });
          if (!dashboard.history?.length) history.textContent = "No pickup activity yet.";
        }
        const updates = $("account-notifications-list");
        if (updates) {
          updates.replaceChildren();
          (dashboard.notifications || []).forEach((item) => {
            const row = document.createElement("article");
            row.className = "rounded-xl bg-slate-50 p-3";
            const message = document.createElement("p");
            message.className = "text-sm text-slate-700";
            message.textContent = item.message || "Account update";
            const date = document.createElement("p");
            date.className = "mt-1 text-xs text-slate-500";
            date.textContent = item.created_at ? new Date(item.created_at).toLocaleString("en-NG") : "";
            row.append(message, date);
            updates.appendChild(row);
          });
          if (!dashboard.notifications?.length) updates.textContent = "No account updates yet.";
        }
        const pause = $("pause-toggle");
        if (pause) {
          pause.dataset.paused = String(dashboard.is_paused);
          pause.textContent = dashboard.is_paused ? "Resume Pickups" : "Pause Pickups";
          pause.disabled = false;
          if ($("pause-description")) $("pause-description").textContent = dashboard.is_paused ? "Recurring pickups are paused." : "Your regular pickup schedule is active.";
        }
        const awaiting = (dashboard.history || []).find((item) => item.confirmation_status === "PENDING");
        if ($("pickup-confirmation")) $("pickup-confirmation").classList.toggle("hidden", !awaiting);
        if (awaiting) {
          $("pickup-approve").onclick = async () => {
            try { await api.pickups.confirm(awaiting.id, "THUMBS_UP"); location.reload(); }
            catch (error) { alert(error.message); }
          };
          $("pickup-dispute").onclick = () => {
            $("pickup-feedback").classList.remove("hidden");
            $("submit-pickup-feedback").classList.remove("hidden");
          };
          $("submit-pickup-feedback").onclick = async () => {
            const reason = $("pickup-feedback").value.trim();
            if (!reason) { alert("Please describe the issue."); return; }
            try { await api.pickups.confirm(awaiting.id, "THUMBS_DOWN", reason); location.reload(); }
            catch (error) { alert(error.message); }
          };
        }
      } catch (error) {
        show($("pickup-notice"), error.message, true);
        if ($("pickup-status")) $("pickup-status").textContent = "Unavailable";
        if ($("pickup-time")) $("pickup-time").textContent = "Unavailable";
        if ($("pickup-address")) $("pickup-address").textContent = "Unavailable";
        if ($("wallet-balance")) $("wallet-balance").textContent = "Unavailable";
        if ($("wallet-points")) $("wallet-points").textContent = "Unavailable";
        if ($("history-list")) $("history-list").textContent = error.message;
        if ($("account-notifications-list")) $("account-notifications-list").textContent = error.message;
        if ($("rate-source-note")) $("rate-source-note").textContent = "Live rates are unavailable. Try refreshing when the service is online.";
        if (initialRateBadge) initialRateBadge.textContent = "OFFLINE";
        if ($("assigned-collector-name")) $("assigned-collector-name").textContent = "Assignment unavailable";
        if ($("assigned-collector-id")) $("assigned-collector-id").textContent = "Collector ID: —";
        if ($("collector-verified-badge")) $("collector-verified-badge").hidden = true;
        if ($("collector-identity-status")) {
          $("collector-identity-status").textContent = "● Assignment unavailable";
          $("collector-identity-status").classList.remove("text-green-700");
          $("collector-identity-status").classList.add("text-amber-700");
        }
        if ($("collector-assignment-note")) $("collector-assignment-note").textContent = "Collector assignment could not be loaded.";
      }
    };
    renderDashboard();
    $("pause-toggle")?.addEventListener("click", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const button = $("pause-toggle");
      try {
        const result = await api.users.pause(button.dataset.paused !== "true");
        button.dataset.paused = String(result.is_paused);
        button.textContent = result.is_paused ? "Resume Pickups" : "Pause Pickups";
        if ($("pause-description")) $("pause-description").textContent = result.is_paused ? "Recurring pickups are paused." : "Your regular pickup schedule is active.";
      } catch (error) { alert(error.message); }
    }, true);
    $("cancel-pickup")?.addEventListener("click", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!dashboard?.next_pickup || !confirm("Skip this scheduled pickup?")) return;
      try { await api.pickups.skip(dashboard.next_pickup.id); location.reload(); }
      catch (error) { alert(error.message); }
    }, true);
    $("oneoff-form")?.addEventListener("submit", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const file = $("oneoff-photo").files[0];
      const message = $("oneoff-message");
      const chosen = $("oneoff-material").value.toUpperCase();
      if (!chosen) { show(message, "Choose a material type.", true); return; }
      if (!file) { show(message, "Choose a load photo first.", true); return; }
      const materials = chosen === "MIXED" ? ["PET", "CANS", "CARTONS", "GLASS"] : [chosen];
      try {
        show(message, "Submitting pickup request…");
        const photo = await photoToDataUrl(file);
        await api.pickups.oneOff(materials, $("oneoff-date").value, photo);
        show(message, "Pickup request submitted.");
        setTimeout(() => location.reload(), 500);
      } catch (error) { show(message, error.message, true); }
    }, true);
    $("oneoff-material")?.addEventListener("change", () => {
      if ($("oneoff-material").value && /material/i.test($("oneoff-message")?.textContent || "")) show($("oneoff-message"), "");
    });
  }

  if (page === "profile-settings.html") {
    const currentRole = session().role;
    if (!["HOUSEHOLD", "ESTATE", "COLLECTOR"].includes(currentRole)) {
      location.replace(currentRole === "ADMIN" ? "../admin/" : "./role-selection.html");
      return;
    }
    const roleLabels = { HOUSEHOLD: "Household", ESTATE: "Estate Manager", COLLECTOR: "Collector" };
    if ($("profile-back-link")) $("profile-back-link").href = currentRole === "COLLECTOR" ? "./collector-home-dashboard.html" : "./household-dashboard.html";
    if ($("profile-role")) $("profile-role").textContent = roleLabels[currentRole];
    $("open-email-change")?.classList.remove("hidden");
    if (currentRole === "COLLECTOR") {
      $("travel-preferences")?.classList.add("hidden");
      $("collector-kyc-profile")?.classList.remove("hidden");
    } else {
      $("travel-preferences")?.classList.remove("hidden");
      $("collector-kyc-profile")?.classList.add("hidden");
    }
    const avatar = $("profile-avatar");
    const avatarPlaceholder = $("profile-avatar-placeholder");
    const avatarInput = $("profile-avatar-file");
    const avatarButton = $("change-profile-avatar");
    const avatarMessage = $("profile-avatar-message");
    const allowedAvatarTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    const maxAvatarBytes = 2 * 1024 * 1024;
    const showAvatar = (url) => {
      if (!avatar || !avatarPlaceholder) return;
      if (!url) {
        avatar.removeAttribute("src");
        avatar.classList.add("hidden");
        avatarPlaceholder.classList.remove("hidden");
        return;
      }
      avatar.onload = () => {
        avatar.classList.remove("hidden");
        avatarPlaceholder.classList.add("hidden");
      };
      avatar.onerror = () => showAvatar(null);
      avatar.src = url;
    };

    const travelToggle = $("travel-toggle");
    const travelMessage = $("travel-toggle-message");
    const passwordEntry = $("change-password");
    const addressEntry = $("open-address-edit");
    const editSection = $("edit-profile-form");
    const passwordSection = $("change-password-form");
    if (travelToggle) travelToggle.disabled = true;
    const fillProfileForm = (user = session().user || {}) => {
      if ($("edit-fullname")) $("edit-fullname").value = user.full_name || session().name || "";
      if ($("edit-email")) $("edit-email").value = user.email || session().email || "";
      if ($("edit-phone")) $("edit-phone").value = user.phone || "";
      if ($("new-email")) $("new-email").value = "";
      const saved = JSON.parse(localStorage.getItem("recycleconnect_profile") || "{}");
      if ($("edit-street")) $("edit-street").value = saved.street || user.address || "";
      if ($("edit-city")) $("edit-city").value = saved.city || "";
      if ($("edit-state")) $("edit-state").value = saved.state || "";
    };
    const openEditProfile = () => {
      fillProfileForm();
      editSection?.classList.remove("hidden");
      editSection?.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    $("edit-profile")?.addEventListener("click", openEditProfile);
    addressEntry?.addEventListener("click", openEditProfile);
    $("close-edit-profile")?.addEventListener("click", () => editSection?.classList.add("hidden"));
    passwordEntry?.addEventListener("click", () => {
      passwordSection?.classList.remove("hidden");
      passwordSection?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("close-password-form")?.addEventListener("click", () => {
      passwordSection?.classList.add("hidden");
      $("password-form")?.reset();
      show($("password-message"), "");
    });

    api.users.getProfile().then((result) => {
      showAvatar(result.profile_image_url);
      const user = result.user || {};
      const current = session();
      current.user = { ...(current.user || {}), ...user };
      current.name = user.full_name || current.name;
      localStorage.setItem("recycleconnect_session", JSON.stringify(current));
      if ($("profile-name")) $("profile-name").textContent = user.full_name || current.name || "";
      if ($("profile-email")) $("profile-email").textContent = user.email || current.email || "";
      fillProfileForm(user);
      if (travelToggle) {
        travelToggle.checked = Boolean(user.is_paused);
        travelToggle.disabled = false;
      }
      if (user.has_password === false && passwordEntry) {
        passwordEntry.hidden = true;
        passwordSection?.classList.add("hidden");
        const googleNote = $("password-google-note");
        if (googleNote) googleNote.hidden = false;
      }
    }).catch((error) => {
      if (avatarMessage) show(avatarMessage, error.message, true);
      if (travelMessage) show(travelMessage, "Could not load your pickup preference: " + error.message, true);
    });

    let collectorKycProfile = null;
    if (currentRole === "COLLECTOR") {
      api.collectors.profile().then((profile) => {
        collectorKycProfile = profile;
        const state = profile.kyc_review_status || profile.kyc_status || "NOT_SUBMITTED";
        const statusLabel = state === "APPROVED"
          ? profile.kyc_revision > 1 ? "Updated and approved" : "Approved"
          : state === "PENDING" ? profile.kyc_revision > 1 ? "Updated · awaiting Admin review" : "Awaiting Admin review"
            : state === "CHANGES_REQUESTED" ? "Changes requested" : state === "REJECTED" ? "Declined" : "Not submitted";
        const statusNode = $("collector-kyc-profile-status");
        if (statusNode) {
          statusNode.textContent = statusLabel;
          statusNode.className = "rounded-full px-3 py-1 text-xs font-semibold " + (state === "APPROVED" ? "bg-green-100 text-green-800" : state === "PENDING" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700");
        }
        const note = $("collector-kyc-profile-note");
        if (note) note.textContent = profile.kyc_review_reason || (state === "APPROVED" ? "Your current KYC is approved. If your identity or vehicle details change, request an update here; pickup access pauses while Admin reviews it." : state === "PENDING" ? "Your KYC details are with Admin. Pickup access stays locked until approval." : "Your collector identity and vehicle details will appear here after you submit KYC.");
        const editKyc = $("collector-kyc-profile-edit");
        const canUpdateKyc = profile.registration_status === "APPROVED" && ["APPROVED", "CHANGES_REQUESTED", "REJECTED"].includes(state);
        if (editKyc) {
          editKyc.hidden = !canUpdateKyc;
          editKyc.textContent = state === "APPROVED" ? "Request KYC update" : "Update and resubmit KYC";
        }
        const details = $("collector-kyc-profile-details");
        if (details) {
          details.replaceChildren();
          const addDetail = (label, value) => {
            if (!value) return;
            const item = document.createElement("p"); item.className = "rounded-lg bg-slate-50 p-3";
            const strong = document.createElement("strong"); strong.textContent = label + ": ";
            const text = document.createElement("span"); text.textContent = value;
            item.append(strong, text); details.appendChild(item);
          };
          addDetail("Vehicle", profile.vehicle_make_model);
          addDetail("Vehicle color", profile.vehicle_color);
          addDetail("Plate number", profile.vehicle_plate_number);
          addDetail("Plate color", profile.plate_color);
          addDetail("ID type", profile.id_doc_type);
          addDetail("NIN", profile.nin_last_four ? `•••••••${profile.nin_last_four}` : null);
          addDetail("Guarantor", profile.guarantor_name);
          addDetail("Relationship", profile.guarantor_relationship);
          addDetail("Guarantor phone", profile.guarantor_phone);
        }
        const image = $("collector-kyc-vehicle-photo");
        if (image) {
          image.hidden = !profile.vehicle_photo_url;
          if (profile.vehicle_photo_url) image.src = profile.vehicle_photo_url;
          else image.removeAttribute("src");
        }
        if ($("collector-kyc-photo-note")) $("collector-kyc-photo-note").textContent = profile.vehicle_photo_url ? "Private vehicle photo · only visible to you and authorized Admin reviewers." : "Vehicle photo will appear here after submission.";
      }).catch((error) => {
        const note = $("collector-kyc-profile-note");
        if (note) note.textContent = error.message || "KYC profile could not be loaded.";
      });

      const updateForm = $("collector-kyc-profile-form");
      const updateNote = $("collector-kyc-profile-update-note");
      const profileKycFields = {
        "profile-kyc-id-type": "id_doc_type",
        "profile-kyc-plate": "vehicle_plate_number",
        "profile-kyc-make-model": "vehicle_make_model",
        "profile-kyc-vehicle-color": "vehicle_color",
        "profile-kyc-plate-color": "plate_color",
        "profile-kyc-guarantor-name": "guarantor_name",
        "profile-kyc-guarantor-phone": "guarantor_phone",
        "profile-kyc-guarantor-relationship": "guarantor_relationship"
      };
      $("collector-kyc-profile-edit")?.addEventListener("click", () => {
        if (!collectorKycProfile || !updateForm) return;
        const state = collectorKycProfile.kyc_review_status || collectorKycProfile.kyc_status;
        if (collectorKycProfile.registration_status !== "APPROVED" || !["APPROVED", "CHANGES_REQUESTED", "REJECTED"].includes(state)) return;
        if (state === "APPROVED" && !window.confirm("Submitting a KYC update pauses pickup access until Admin reviews and approves the new details. Continue?")) return;
        for (const [id, key] of Object.entries(profileKycFields)) {
          const field = $(id);
          if (field) field.value = collectorKycProfile[key] || "";
        }
        $("profile-kyc-nin").value = "";
        $("profile-kyc-id-file").value = "";
        $("profile-kyc-selfie-file").value = "";
        $("profile-kyc-vehicle-file").value = "";
        if (updateNote) {
          updateNote.textContent = state === "APPROVED"
            ? "Your KYC update is not sent yet. Pickup access will pause only after you submit it."
            : `Admin requested a corrected KYC submission.${collectorKycProfile.kyc_review_reason ? ` Note: ${collectorKycProfile.kyc_review_reason}` : ""}`;
          updateNote.classList.remove("hidden");
        }
        updateForm.hidden = false;
        updateForm.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      $("collector-kyc-profile-cancel")?.addEventListener("click", () => {
        if (updateForm) updateForm.hidden = true;
        if (updateNote) updateNote.classList.add("hidden");
        updateForm?.reset();
      });
      updateForm?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const files = [
          [$("profile-kyc-id-file").files[0], "ID document", ["image/jpeg", "image/png", "image/webp", "application/pdf"]],
          [$("profile-kyc-selfie-file").files[0], "Selfie", ["image/jpeg", "image/png", "image/webp"]],
          [$("profile-kyc-vehicle-file").files[0], "Vehicle photo", ["image/jpeg", "image/png", "image/webp"]]
        ];
        for (const [file, label, types] of files) {
          if (!file) { show($("collector-kyc-profile-update-status"), `Choose a new ${label.toLowerCase()} file.`, true); return; }
          if (file.size > 5 * 1024 * 1024) { show($("collector-kyc-profile-update-status"), `${label} must be 5 MB or smaller.`, true); return; }
          if (!types.includes(file.type)) { show($("collector-kyc-profile-update-status"), `Choose a supported ${label.toLowerCase()} file.`, true); return; }
        }
        const details = {
          nin_number: $("profile-kyc-nin").value.trim(),
          id_doc_type: $("profile-kyc-id-type").value,
          vehicle_plate_number: $("profile-kyc-plate").value.trim(),
          vehicle_make_model: $("profile-kyc-make-model").value.trim(),
          vehicle_color: $("profile-kyc-vehicle-color").value.trim(),
          plate_color: $("profile-kyc-plate-color").value.trim(),
          guarantor_name: $("profile-kyc-guarantor-name").value.trim(),
          guarantor_phone: $("profile-kyc-guarantor-phone").value.trim().replace(/[\s().-]/g, ""),
          guarantor_relationship: $("profile-kyc-guarantor-relationship").value.trim()
        };
        if (!/^\d{11}$/.test(details.nin_number)) { show($("collector-kyc-profile-update-status"), "Enter the full NIN as exactly 11 digits.", true); return; }
        if (!/^\+?\d{7,15}$/.test(details.guarantor_phone)) { show($("collector-kyc-profile-update-status"), "Enter a valid guarantor phone number.", true); return; }
        const submit = updateForm.querySelector('button[type="submit"]');
        submit.disabled = true;
        try {
          show($("collector-kyc-profile-update-status"), "Uploading new ID evidence…");
          const idDoc = await api.collectors.uploadKycFile(files[0][0], "id-document");
          show($("collector-kyc-profile-update-status"), "Uploading new selfie…");
          const selfie = await api.collectors.uploadKycFile(files[1][0], "selfie");
          show($("collector-kyc-profile-update-status"), "Uploading new vehicle photo…");
          const vehicle = await api.collectors.uploadKycFile(files[2][0], "vehicle");
          show($("collector-kyc-profile-update-status"), "Submitting your updated KYC for Admin review…");
          await api.collectors.submitKyc({ ...details, id_doc_path: idDoc.path, live_selfie_path: selfie.path, vehicle_photo_path: vehicle.path });
          show($("collector-kyc-profile-update-status"), "KYC submitted. Pickup access is paused until Admin reviews the updated details.");
          if (updateNote) updateNote.textContent = "Updated KYC is awaiting Admin review. Pickup actions remain locked until it is approved.";
          updateForm.hidden = true;
          const statusNode = $("collector-kyc-profile-status");
          if (statusNode) {
            statusNode.textContent = "Updated · awaiting Admin review";
            statusNode.className = "rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800";
          }
          setTimeout(() => location.reload(), 900);
        } catch (error) {
          show($("collector-kyc-profile-update-status"), error.message || "The KYC update could not be submitted. Try again.", true);
        } finally { submit.disabled = false; }
      });
    }

    $("open-email-change")?.addEventListener("click", () => {
      $("email-change-form")?.classList.remove("hidden");
      $("email-change-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    $("close-email-change")?.addEventListener("click", () => {
      $("email-change-form")?.classList.add("hidden");
      $("email-change-request-form")?.reset();
      show($("email-change-message"), "");
    });
    $("email-change-request-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submit = event.currentTarget.querySelector("button[type=submit]");
      submit.disabled = true;
      show($("email-change-message"), "Sending a confirmation link…");
      try {
        const result = await api.auth.requestEmailChange($("new-email").value.trim());
        show($("email-change-message"), result.message || "Check the new address for a confirmation link.");
        event.currentTarget.reset();
      } catch (error) { show($("email-change-message"), error.message, true); }
      finally { submit.disabled = false; }
    });

    travelToggle?.addEventListener("change", async () => {
      const requestedPaused = travelToggle.checked;
      travelToggle.disabled = true;
      show(travelMessage, "Saving pickup preference…");
      try {
        const result = await api.users.pause(requestedPaused);
        travelToggle.checked = Boolean(result.is_paused);
        show(travelMessage, result.is_paused ? "Recurring pickups are paused." : "Recurring pickups are active.");
      } catch (error) {
        travelToggle.checked = !requestedPaused;
        show(travelMessage, error.message, true);
      } finally { travelToggle.disabled = false; }
    });

    $("password-form")?.addEventListener("submit", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const currentPassword = $("current-password").value;
      const newPassword = $("new-password").value;
      if (newPassword !== $("confirm-password").value) {
        show($("password-message"), "The new passwords do not match.", true); return;
      }
      if (newPassword.length < 8 || newPassword.length > 128) {
        show($("password-message"), "Use a password between 8 and 128 characters.", true); return;
      }
      const submit = event.currentTarget.querySelector("button[type=submit]");
      submit.disabled = true;
      show($("password-message"), "Updating password…");
      try {
        await api.auth.changePassword(currentPassword, newPassword);
        event.currentTarget.reset();
        show($("password-message"), "Password updated.");
      } catch (error) { show($("password-message"), error.message, true); }
      finally { submit.disabled = false; }
    }, true);

    avatarButton?.addEventListener("click", () => avatarInput?.click());
    avatarInput?.addEventListener("change", async () => {
      const file = avatarInput.files?.[0];
      if (!file) return;
      if (!allowedAvatarTypes.has(file.type)) {
        show(avatarMessage, "Choose a JPEG, PNG, or WebP image.", true);
        avatarInput.value = "";
        return;
      }
      if (file.size > maxAvatarBytes) {
        show(avatarMessage, "Choose an image that is 2 MB or smaller.", true);
        avatarInput.value = "";
        return;
      }

      avatarButton.disabled = true;
      show(avatarMessage, "Uploading profile photo…");
      try {
        const result = await api.users.uploadProfileImage(file);
        showAvatar(result.profile_image_url);
        show(avatarMessage, "Profile photo updated.");
      } catch (error) {
        show(avatarMessage, error.message, true);
      } finally {
        avatarButton.disabled = false;
        avatarInput.value = "";
      }
    });

    if ($("edit-email")) $("edit-email").readOnly = true;
    $("profile-form")?.addEventListener("submit", async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const form = event.currentTarget;
      const saveButton = form.querySelector("button[type=submit]");
      const saveMessage = $("profile-save-message");
      const profile = JSON.parse(localStorage.getItem("recycleconnect_profile") || "{}");
      const fullName = $("edit-fullname").value.trim();
      const street = $("edit-street").value.trim();
      const city = $("edit-city").value.trim();
      const state = $("edit-state").value.trim();
      const address = [street, city, state].filter(Boolean).join(", ");
      saveButton.disabled = true;
      show(saveMessage, "Saving your profile…");
      try {
        const response = await api.users.profile({
          full_name: fullName, address, phone: $("edit-phone").value.trim() || null
        });
        const updated = { ...profile, fullName, street, city, state, address, phone: $("edit-phone").value.trim() };
        localStorage.setItem("recycleconnect_profile", JSON.stringify(updated));
        const current = session();
        current.name = fullName;
        current.user = response.user;
        localStorage.setItem("recycleconnect_session", JSON.stringify(current));
        localStorage.setItem("recycleconnect_user", JSON.stringify({
          id: response.user.id, name: fullName, email: response.user.email, role: response.user.role
        }));
        if ($("profile-name")) $("profile-name").textContent = fullName;
        if ($("profile-email")) $("profile-email").textContent = response.user.email || current.email || "";
        show(saveMessage, "Profile details saved to your account.");
      } catch (error) { show(saveMessage, error.message || "Your profile could not be saved. Please try again.", true); }
      finally { saveButton.disabled = false; }
    }, true);
    $("logout-button")?.addEventListener("click", (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      if (confirm("Are you sure you want to log out?")) { api.signOut(); location.href = "./auth-choice.html"; }
    }, true);
  }

  if (page === "balance-history.html" || page === "rewards.html") {
    if ($("history-naira")) $("history-naira").textContent = "Loading…";
    if ($("history-list")) $("history-list").textContent = "Loading pickup activity…";
    if ($("rewards-naira")) $("rewards-naira").textContent = "Loading…";
    if ($("rewards-history")) $("rewards-history").textContent = "Loading pickup activity…";
    const redeemButton = page === "balance-history.html" ? $("redeem-button") : $("open-redeem");
    if (redeemButton) redeemButton.disabled = true;
    if (page === "balance-history.html") {
      let historyPage = 1;
      const loadHouseholdHistory = async (requestedPage = 1) => {
        historyPage = requestedPage;
        const list = $("history-list");
        list.textContent = "Loading pickup activity…";
        try {
          const result = await api.pickups.history(historyPage);
          list.replaceChildren();
          (result.history || []).forEach((item) => {
            const row = document.createElement("article"); row.className = "rounded-xl border border-slate-200 bg-white p-4";
            const status = { SCHEDULED: "Scheduled", EN_ROUTE: "En route", ARRIVED: "Arrived", COMPLETED: "Completed", DISPUTED: "Disputed", SKIPPED: "Skipped" }[item.status] || item.status;
            const details = document.createElement("p"); details.className = "text-sm font-semibold";
            details.textContent = `${status} pickup · ${new Date(item.scheduled_date).toLocaleDateString("en-NG")}`;
            const info = document.createElement("p"); info.className = "mt-1 text-xs text-slate-500";
            info.textContent = `${(item.materials || []).join(", ") || "Materials not listed"}${item.total_kg ? ` · ${Number(item.total_kg).toLocaleString("en-NG")} kg` : ""}${item.total_payout ? ` · ₦${Number(item.total_payout).toLocaleString("en-NG")}` : ""}`;
            row.append(details, info); list.appendChild(row);
          });
          if (!result.total) list.textContent = "No pickup activity yet.";
          $("household-history-page").textContent = `Page ${result.page} · ${result.total} pickups`;
          $("household-history-prev").disabled = result.page <= 1;
          $("household-history-next").disabled = result.page * result.page_size >= result.total;
        } catch (error) { list.textContent = error.message || "Could not load pickup activity."; }
      };
      $("household-history-prev")?.addEventListener("click", () => loadHouseholdHistory(historyPage - 1));
      $("household-history-next")?.addEventListener("click", () => loadHouseholdHistory(historyPage + 1));
      loadHouseholdHistory();
    }
    api.pickups.dashboard().then((data) => {
      if (page === "balance-history.html") {
        const walletValue = data.wallet_balance_formatted || "₦" + Number(data.wallet_balance || 0).toLocaleString("en-NG");
        if ($("history-points")) $("history-points").textContent = walletValue;
        if ($("history-naira")) $("history-naira").textContent = walletValue;
      const button = $("redeem-button"); if (button) { button.disabled = true; button.title = "Redemption is not supported by the backend API"; }
      } else {
        const points = Number(data.points_balance ?? data.wallet_balance ?? 0);
        if ($("rewards-points")) $("rewards-points").textContent = points.toLocaleString("en-NG") + " Points";
        if ($("rewards-naira")) $("rewards-naira").textContent = "₦" + points.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const button = $("open-redeem"); if (button) { button.disabled = true; button.title = "Redemption is not supported by the backend API"; }
        const list = $("rewards-history");
        if (list) list.textContent = (data.history || []).map((item) => item.status + " pickup · " + (item.total_kg || 0) + " kg · ₦" + Number(item.total_payout || 0).toLocaleString("en-NG")).join("\n") || "No pickup activity yet.";
      }
    }).catch((error) => {
      const target = $("history-list") || $("rewards-history");
      show(target, error.message, true);
      if ($("history-points")) $("history-points").textContent = "Unavailable";
      if ($("rewards-points")) $("rewards-points").textContent = "Unavailable";
      if ($("history-naira")) $("history-naira").textContent = "Unavailable";
      if ($("rewards-naira")) $("rewards-naira").textContent = "Unavailable";
    });
  }

  if (page === "collector-dashboard.html") {
    const current = session();
    if (!current.authenticated || current.role !== "COLLECTOR") { location.replace("./login.html"); return; }
    if ($("collector-name")) $("collector-name").textContent = current.name || "Collector";
    const notice = $("collector-notice");
    const phoneStatus = $("collector-phone-status");
    const kycFields = $("collector-kyc-fields");
    let collectorStatus = null;
    let collectorKycFieldsLoaded = false;
    const loadCollectorStatus = async () => {
      const status = await api.collectors.profile();
      collectorStatus = status;
      if (!collectorKycFieldsLoaded) {
        const existingKyc = {
          "id-doc-type": status.id_doc_type,
          "vehicle-plate-number": status.vehicle_plate_number,
          "vehicle-make-model": status.vehicle_make_model,
          "vehicle-color": status.vehicle_color,
          "plate-color": status.plate_color,
          "guarantor-name": status.guarantor_name,
          "guarantor-phone": status.guarantor_phone,
          "guarantor-relationship": status.guarantor_relationship
        };
        for (const [id, value] of Object.entries(existingKyc)) {
          const field = $(id);
          if (field && value) field.value = value;
        }
        collectorKycFieldsLoaded = true;
      }
      const cachedProfile = JSON.parse(localStorage.getItem("recycleconnect_profile") || "{}");
      const hasPhone = typeof status.has_phone === "boolean"
        ? status.has_phone
        : Boolean(current.user?.phone || cachedProfile.phone);
      if (phoneStatus) phoneStatus.textContent = hasPhone
        ? "Contact number is on your account. SMS ownership checks are not configured; an Admin reviews the supplied number manually."
        : "Add a contact number in Profile before Admin can review your collector signup.";
      const profileLink = $("collector-profile-link");
      if (profileLink) profileLink.hidden = hasPhone;
      const registrationState = status.registration_status || "APPROVED";
      const registrationMessages = {
        PENDING: "Your signup and contact details are waiting for the first Admin review. KYC unlocks after acceptance.",
        APPROVED: "Signup accepted. You can complete the identity and vehicle KYC below.",
        REJECTED: `Signup declined${status.registration_reason ? `: ${status.registration_reason}` : ". Contact support for help."}`
      };
      if ($("collector-registration-status")) {
        $("collector-registration-status").textContent = registrationMessages[registrationState] || `Signup review: ${registrationState}.`;
      }
      const state = status.kyc_review_status || status.kyc_status || "NOT_SUBMITTED";
      const approved = state === "APPROVED";
      const approvalBanner = $("collector-kyc-approved-banner");
      if (approvalBanner) approvalBanner.hidden = !approved;
      if (approved) {
        const approvedMessage = $("collector-kyc-approved-message");
        const continueLink = $("collector-kyc-approved-home");
        const canStartWork = registrationState === "APPROVED";
        if (approvedMessage) approvedMessage.textContent = canStartWork
          ? `Your identity and vehicle details are approved${status.badge_id ? ` · badge ${status.badge_id}` : ""}. Continue to your pickup queue. To request changes, use Profile.`
          : "Your KYC is approved, but Admin must review your updated contact details before pickup access resumes.";
        if (continueLink) continueLink.hidden = !canStartWork;
      }
      const kycSection = $("collector-kyc-section");
      if (kycSection) kycSection.hidden = approved || registrationState !== "APPROVED" || !hasPhone || state !== "NOT_SUBMITTED";
      const followupBanner = $("collector-kyc-followup-banner");
      const followupTitle = $("collector-kyc-followup-title");
      const followupMessage = $("collector-kyc-followup-message");
      const followupProfileLink = $("collector-kyc-followup-profile-link");
      const needsFollowup = state === "PENDING" || state === "CHANGES_REQUESTED" || state === "REJECTED";
      if (followupBanner) followupBanner.hidden = !needsFollowup;
      if (followupTitle) followupTitle.textContent = state === "PENDING" ? "KYC submitted · awaiting Admin review" : state === "CHANGES_REQUESTED" ? "Admin requested KYC corrections" : "KYC was declined";
      if (followupMessage) followupMessage.textContent = state === "PENDING"
        ? "Your evidence is with Admin for review. Pickup actions stay locked until a decision is recorded."
        : state === "CHANGES_REQUESTED"
          ? `Update the requested details from Profile and submit fresh evidence.${status.kyc_review_reason ? ` Admin note: ${status.kyc_review_reason}` : ""}`
          : `Contact Admin or update your application from Profile before resubmitting.${status.kyc_review_reason ? ` Admin note: ${status.kyc_review_reason}` : ""}`;
      if (followupProfileLink) followupProfileLink.hidden = registrationState !== "APPROVED" || !["CHANGES_REQUESTED", "REJECTED"].includes(state);
      if ($("collector-kyc-status")) {
        const messages = {
          NOT_SUBMITTED: "Complete the KYC form after your signup review is accepted. The Admin will review the NIN details and private evidence.",
          PENDING: "KYC received. An Admin is reviewing your details and evidence. Pickup actions stay locked during review.",
          APPROVED: `Approved${status.badge_id ? ` · badge ${status.badge_id}` : ""}. You can now access collector pickup actions.`,
          REJECTED: `KYC declined${status.kyc_review_reason ? `: ${status.kyc_review_reason}` : ". Contact support for next steps."}`,
          CHANGES_REQUESTED: `Admin asked you to update and resubmit your KYC${status.kyc_review_reason ? `: ${status.kyc_review_reason}` : "."}`
        };
        $("collector-kyc-status").textContent = messages[state] || `Verification status: ${state}.`;
        const canEditKyc = hasPhone && registrationState === "APPROVED" && state === "NOT_SUBMITTED";
        if (kycFields) kycFields.disabled = !canEditKyc;
      }
      if ($("collector-home-link")) $("collector-home-link").hidden = !(approved && registrationState === "APPROVED");
      return status;
    };
    const refreshCollectorStatus = async () => {
      try {
        const status = await loadCollectorStatus();
        await loadPins();
        return status;
      } catch (error) {
        if (phoneStatus) phoneStatus.textContent = error.message;
        if ($("collector-kyc-status")) $("collector-kyc-status").textContent = "Verification status could not be loaded.";
        if (pinList) pinList.textContent = "Pickup access stays locked until both Admin reviews are complete.";
      }
    };
    $("collector-refresh-status")?.addEventListener("click", refreshCollectorStatus);
    refreshCollectorStatus();
    const pinList = $("collector-pins");
    const weightPanel = $("weigh-panel");
    let activePickupId = null;

    const loadPins = async () => {
      if (pinList) pinList.textContent = "Loading pickup requests…";
      const registration = collectorStatus?.registration_status;
      const kyc = collectorStatus?.kyc_review_status || collectorStatus?.kyc_status;
      if (registration !== "APPROVED" || kyc !== "APPROVED") {
        if (pinList) pinList.textContent = registration === "PENDING"
          ? "Pickup queue unlocks after the Admin accepts your signup, then approves your KYC."
          : registration === "REJECTED"
            ? "Pickup access is unavailable because your collector signup was declined."
            : registration === "APPROVED" && kyc === "PENDING"
              ? "Your KYC is with the Admin for review. Pickup actions remain locked."
              : "Pickup queue unlocks after both Admin reviews are approved.";
        return;
      }
      try {
        const result = await api.collectors.mapPins($("pin-date")?.value || "");
        if (!pinList) return;
        pinList.replaceChildren();
        (result.pins || []).forEach((pin) => {
          const card = document.createElement("article");
          card.className = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
          const title = document.createElement("h3"); title.className = "font-semibold";
          title.textContent = `${pin.status} · ${new Date(pin.scheduled_date).toLocaleString("en-NG")}`;
          const address = document.createElement("p"); address.className = "mt-2 text-sm text-slate-600"; address.textContent = pin.address || "No address";
          const materials = document.createElement("p"); materials.className = "mt-1 text-sm text-slate-600";
          materials.textContent = `Materials: ${(pin.materials || []).join(", ") || "Not specified"}`;
          const photoUrl = String(pin.load_photo_url || "").trim();
          let photo = null;
          if (/^data:image\/(jpeg|png|webp);base64,/i.test(photoUrl) || /^https:\/\//i.test(photoUrl)) {
            photo = document.createElement("img");
            photo.src = photoUrl; photo.alt = "Household pickup photo"; photo.loading = "lazy";
            photo.className = "mt-3 max-h-48 w-full rounded-xl object-contain";
          }
          const actions = document.createElement("div"); actions.className = "mt-4 flex flex-wrap gap-2";
          const addAction = (label, handler) => {
            const button = document.createElement("button"); button.type = "button";
            button.className = "rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800";
            button.textContent = label; button.addEventListener("click", handler); actions.appendChild(button);
          };
          if (pin.status === "SCHEDULED") addAction("Start route", async () => {
            try { await api.collectors.updatePickupStatus(pin.pickup_id, "EN_ROUTE"); await loadPins(); }
            catch (error) { show(notice, error.message, true); }
          });
          if (pin.status === "EN_ROUTE") addAction("Mark arrived", async () => {
            try { await api.collectors.updatePickupStatus(pin.pickup_id, "ARRIVED"); await loadPins(); }
            catch (error) { show(notice, error.message, true); }
          });
          if (pin.status === "ARRIVED") addAction("Record weights", () => {
            activePickupId = pin.pickup_id;
            if (weightPanel) { weightPanel.classList.remove("hidden"); weightPanel.scrollIntoView({ behavior: "smooth", block: "center" }); }
          });
          card.append(title, address, materials);
          if (photo) card.appendChild(photo);
          card.appendChild(actions); pinList.appendChild(card);
        });
        if (!result.pins?.length) pinList.textContent = "No pickup requests are available for this date.";
        show(notice, "Pickup list updated.");
      } catch (error) {
        if (pinList) pinList.textContent = error.message;
        show(notice, error.message, true);
      }
    };

    $("collector-kyc-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const idFile = $("id-doc-file")?.files?.[0];
      const selfieFile = $("live-selfie-file")?.files?.[0];
      const vehicleFile = $("vehicle-photo-file")?.files?.[0];
      const uploads = [[idFile, "ID document"], [selfieFile, "Selfie"], [vehicleFile, "Vehicle photo"]];
      const maxFileBytes = 5 * 1024 * 1024;
      for (const [file, label] of uploads) {
        if (!file) { show(notice, `Choose a file for ${label.toLowerCase()}.`, true); return; }
        if (file.size > maxFileBytes) { show(notice, `${label} must be 5 MB or smaller.`, true); return; }
      }
      const allowedTypes = [["image/jpeg", "image/png", "image/webp", "application/pdf"], ["image/jpeg", "image/png", "image/webp"], ["image/jpeg", "image/png", "image/webp"]];
      for (let i = 0; i < uploads.length; i += 1) {
        if (!allowedTypes[i].includes(uploads[i][0].type)) { show(notice, `${uploads[i][1]} has an unsupported file type. Choose a supported image${i === 0 ? " or PDF" : ""}.`, true); return; }
      }
      const details = {
        nin_number: $("nin-number")?.value.trim() || "",
        id_doc_type: $("id-doc-type")?.value || "",
        vehicle_plate_number: $("vehicle-plate-number")?.value.trim() || "",
        guarantor_name: $("guarantor-name")?.value.trim() || "",
        guarantor_phone: $("guarantor-phone")?.value.trim() || "",
        guarantor_relationship: $("guarantor-relationship")?.value.trim() || "",
        vehicle_make_model: $("vehicle-make-model")?.value.trim() || "",
        vehicle_color: $("vehicle-color")?.value.trim() || "",
        plate_color: $("plate-color")?.value.trim() || ""
      };
      if (Object.values(details).some((value) => !value)) { show(notice, "Complete all required fields before uploading files.", true); return; }
      if (!/^\d{11}$/.test(details.nin_number)) { show(notice, "Enter the NIN as exactly 11 digits, without spaces or symbols.", true); $("nin-number")?.focus(); return; }
      details.guarantor_phone = details.guarantor_phone.replace(/[\s().-]/g, "");
      if (!/^\+?\d{7,15}$/.test(details.guarantor_phone)) { show(notice, "Enter a valid guarantor number with 7 to 15 digits.", true); $("guarantor-phone")?.focus(); return; }
      if (details.vehicle_plate_number.length < 2 || details.vehicle_plate_number.length > 20) {
        show(notice, "Enter a vehicle plate number between 2 and 20 characters.", true); return;
      }
      if (details.vehicle_make_model.length < 2 || details.vehicle_make_model.length > 120) {
        show(notice, "Enter the vehicle make and model (2–120 characters).", true); $("vehicle-make-model")?.focus(); return;
      }
      if (details.vehicle_color.length > 60 || details.plate_color.length > 60) {
        show(notice, "Vehicle and plate colors must be 60 characters or fewer.", true); return;
      }
      const submitButton = event.currentTarget.querySelector('button[type="submit"]');
      try {
        if (submitButton) submitButton.disabled = true;
        show(notice, "Uploading your ID document…");
        const id = await api.collectors.uploadKycFile(idFile, "id-document");
        show(notice, "Uploading your selfie…");
        const selfie = await api.collectors.uploadKycFile(selfieFile, "selfie");
        show(notice, "Uploading your vehicle photo…");
        const vehicle = await api.collectors.uploadKycFile(vehicleFile, "vehicle");
        show(notice, "Submitting your KYC for Admin review…");
        await api.collectors.submitKyc({
          ...details,
          id_doc_path: id.path,
          live_selfie_path: selfie.path,
          vehicle_photo_path: vehicle.path
        });
        show(notice, "KYC submitted. Pickup access stays locked until Admin reviews and approves these details.");
        if ($("collector-kyc-status")) $("collector-kyc-status").textContent = "Verification status: PENDING.";
        if (kycFields) kycFields.disabled = true;
        await refreshCollectorStatus();
      } catch (error) { show(notice, error.message || "KYC could not be submitted. Check your details and try again.", true); }
      finally { if (submitButton) submitButton.disabled = false; }
    });

    $("refresh-pins")?.addEventListener("click", loadPins);
    $("pin-date")?.addEventListener("change", loadPins);
    $("collector-logout")?.addEventListener("click", () => { api.signOut(); location.href = "./auth-choice.html"; });
    $("weigh-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!activePickupId) { show(notice, "Choose an arrived pickup first.", true); return; }
      const weights = {};
      ["PET", "CANS", "CARTONS", "GLASS"].forEach((material) => {
        const value = Number($("weight-" + material)?.value || 0);
        if (value > 0) weights[material] = value;
      });
      try {
        const photoFile = $("scale-photo-file")?.files?.[0];
        if (!$("householder-present").checked && !photoFile) {
          show(notice, "Upload a scale photo when the householder is absent.", true); return;
        }
        if (photoFile && photoFile.size > 5 * 1024 * 1024) {
          show(notice, "The scale photo must be 5 MB or smaller.", true); return;
        }
        let scalePhotoPath;
        if (photoFile) scalePhotoPath = (await api.collectors.uploadScalePhoto(activePickupId, photoFile)).path;
        await api.collectors.weighPickup(activePickupId, {
          householder_present: $("householder-present").checked,
          scale_photo_path: scalePhotoPath,
          weights
        });
        show(notice, "Weights saved and the household wallet was credited.");
        if (weightPanel) weightPanel.classList.add("hidden");
        event.target.reset(); activePickupId = null; await loadPins();
      } catch (error) { show(notice, error.message, true); }
    });
    loadPins();
  }

  if (page === "admin-dashboard.html") {
    const current = session();
    if (!current.authenticated || current.role !== "ADMIN") { location.replace("../admin/"); return; }
    if ($("admin-name")) $("admin-name").textContent = current.name || "Administrator";
    const notice = $("admin-notice");
    const loadAdmin = async () => {
      try {
        const [overview, rates] = await Promise.all([
          api.admin.overview(), api.rates.list()
        ]);
        if ($("today-pickups")) $("today-pickups").textContent = overview.today_pickups ?? "0";
        if ($("today-kg")) $("today-kg").textContent = `${Number(overview.today_kg || 0).toLocaleString("en-NG")} kg`;
        if ($("today-payouts")) $("today-payouts").textContent = overview.today_payouts_formatted || "₦0";
        (rates.rates || []).forEach((rate) => { const input = $("rate-" + rate.material); if (input) input.value = rate.rate_per_kg; });
        show(notice, "Admin data refreshed.");
      } catch (error) { show(notice, error.message, true); }
    };
    $("rates-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const rates = ["PET", "CANS", "CARTONS", "GLASS"].map((material) => ({
        material, rate_per_kg: Number($("rate-" + material)?.value)
      }));
      try { await api.admin.updateRates(rates); show(notice, "Rates saved."); await loadAdmin(); }
      catch (error) { show(notice, error.message, true); }
    });
    $("admin-refresh")?.addEventListener("click", loadAdmin);
    $("admin-logout")?.addEventListener("click", () => { api.signOut(); location.replace("../admin/"); });
    loadAdmin();
  }

  if (page === "admin-history.html") {
    const current = session();
    if (!current.authenticated || current.role !== "ADMIN") { location.replace("../admin/"); return; }
    let currentPage = 1;
    let totalPickups = 0;
    let pageSize = 10;
    let loadingHistory = false;
    const list = $("admin-history-list");
    const previousButton = $("admin-history-prev");
    const nextButton = $("admin-history-next");
    const updatePagination = () => {
      if ($("admin-history-page")) {
        const totalPages = Math.max(1, Math.ceil(totalPickups / pageSize));
        $("admin-history-page").textContent = `Page ${currentPage} of ${totalPages} · ${totalPickups} pickups`;
      }
      if (previousButton) previousButton.disabled = loadingHistory || currentPage <= 1;
      if (nextButton) nextButton.disabled = loadingHistory || currentPage * pageSize >= totalPickups;
    };
    const statusText = { SCHEDULED: "Scheduled", EN_ROUTE: "En route", ARRIVED: "Arrived", COMPLETED: "Completed", DISPUTED: "Disputed", SKIPPED: "Skipped" };
    const loadHistory = async (requestedPage = 1) => {
      if (loadingHistory) return;
      const page = Math.max(1, Number.parseInt(requestedPage, 10) || 1);
      loadingHistory = true;
      updatePagination();
      list.textContent = "Loading pickup records…";
      try {
        const data = await api.admin.pickupHistory(page);
        currentPage = Number(data.page) || page;
        totalPickups = Number(data.total) || 0;
        pageSize = Number(data.page_size) || 10;
        list.replaceChildren();
        (data.history || []).forEach((pickup) => {
          const row = document.createElement("article"); row.className = "grid gap-2 p-4 text-sm sm:grid-cols-4 sm:items-center";
          const date = document.createElement("strong"); date.textContent = new Date(pickup.scheduled_date).toLocaleString("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
          const people = document.createElement("span"); people.textContent = `Household: ${pickup.household_name || "Unknown"}${pickup.collector_name ? ` · Collector: ${pickup.collector_name}` : " · Collector not assigned"}`;
          const state = document.createElement("span");
          state.textContent = `${pickup.admin_removed_at ? "Removed by Admin" : (statusText[pickup.status] || pickup.status || "Status unavailable")} · ${(pickup.materials || []).join(", ") || "Materials not listed"}${pickup.admin_removal_reason ? ` · Reason: ${pickup.admin_removal_reason}` : ""}`;
          const total = document.createElement("span"); total.className = "font-semibold sm:text-right"; total.textContent = `${Number(pickup.total_kg || 0).toLocaleString("en-NG")} kg · ₦${Number(pickup.total_payout || 0).toLocaleString("en-NG")}`;
          row.append(date, people, state, total);
          if (pickup.status === "SCHEDULED" && !pickup.admin_removed_at) {
            const remove = document.createElement("button");
            remove.type = "button"; remove.className = "rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 sm:col-span-4 sm:justify-self-end";
            remove.textContent = "Remove scheduled pickup";
            remove.addEventListener("click", async () => {
              if (!window.confirm("Remove this scheduled pickup from the active schedule? The removal will be recorded in Admin history.")) return;
              try {
                await api.admin.removePickup(pickup.pickup_id);
                show($("admin-history-notice"), "Pickup removed. The action is recorded in moderation history.");
                await loadHistory(currentPage);
              } catch (error) { show($("admin-history-notice"), error.message, true); }
            });
            row.append(remove);
          }
          const purge = document.createElement("button");
          purge.type = "button";
          purge.className = "rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 sm:col-span-4 sm:justify-self-end";
          purge.textContent = "Delete pickup permanently";
          purge.title = "Removes the pickup, disputes, linked wallet entries, and reverses the linked wallet amount when safe.";
          purge.addEventListener("click", async () => {
            if (!window.confirm("Permanently delete this pickup, its linked disputes and wallet entries, and reverse the linked household wallet credit? This action is recorded and cannot be undone.")) return;
            purge.disabled = true;
            try {
              const result = await api.admin.purgePickup(pickup.pickup_id);
              show($("admin-history-notice"), result.storage_cleanup_complete ? "Pickup, linked disputes, and wallet entries were deleted; wallet credit was reversed." : "Pickup was deleted, but its private scale photo needs cleanup in Supabase Storage.");
              await loadHistory(currentPage);
            } catch (error) { show($("admin-history-notice"), error.message || "Could not delete this pickup safely.", true); purge.disabled = false; }
          });
          row.append(purge);
          list.appendChild(row);
        });
        if (!data.total) { const empty = document.createElement("p"); empty.className = "p-5 text-sm text-slate-500"; empty.textContent = "No pickup records are available."; list.appendChild(empty); }
        show($("admin-history-notice"), "Pickup history loaded from the platform database.");
      } catch (error) {
        list.textContent = error.message || "Could not load pickup history.";
        show($("admin-history-notice"), error.message || "Could not load pickup history.", true);
      } finally {
        loadingHistory = false;
        updatePagination();
      }
    };
    previousButton?.addEventListener("click", () => loadHistory(currentPage - 1));
    nextButton?.addEventListener("click", () => loadHistory(currentPage + 1));
    $("admin-history-logout")?.addEventListener("click", () => { api.signOut(); location.replace("../admin/"); });
    loadHistory();
  }
})();
