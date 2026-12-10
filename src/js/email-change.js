(() => {
  const status = document.getElementById("email-change-status");
  const profileLink = document.getElementById("profile-link");
  const signinLink = document.getElementById("signin-link");
  const confirmButton = document.getElementById("confirm-email-change");
  const token = new URLSearchParams(location.search).get("token") || "";
  const api = window.RecycleConnectAPI;

  if (!token || !api) {
    status.textContent = "This email confirmation link is invalid. Request a new one from your profile.";
    confirmButton.hidden = true;
    signinLink.hidden = false;
    return;
  }

  confirmButton.addEventListener("click", async () => {
    confirmButton.disabled = true;
    status.textContent = "Confirming your email…";
    history.replaceState(null, "", location.pathname);
    try {
      const result = await api.auth.confirmEmailChange(token);
      status.textContent = result.contact_review_required
        ? "Email confirmed. Your account email is updated. An Admin must review the updated collector contact details before pickup access resumes."
        : "Email confirmed. Your account email is updated.";
      const session = api.session();
      if (session.authenticated) {
        session.email = result.email;
        session.user = {
          ...(session.user || {}), email: result.email,
          ...(result.registration_status ? { collector_registration_status: result.registration_status } : {})
        };
        localStorage.setItem("recycleconnect_session", JSON.stringify(session));
        localStorage.setItem("recycleconnect_user", JSON.stringify({
          id: session.userId, name: session.name || "", email: result.email, role: session.role
        }));
        const profile = JSON.parse(localStorage.getItem("recycleconnect_profile") || "{}");
        profile.email = result.email;
        localStorage.setItem("recycleconnect_profile", JSON.stringify(profile));
        profileLink.hidden = false;
      } else {
        signinLink.hidden = false;
      }
      confirmButton.hidden = true;
    } catch (error) {
      status.textContent = error.message || "This email confirmation link is invalid or expired. Request a new one.";
      confirmButton.disabled = false;
      signinLink.hidden = false;
    }
  });
})();
