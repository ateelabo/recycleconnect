(() => {
  let initialized = false;
  let promptActive = false;
  let promptResetTimer = null;
  let activeMessage = null;
  let activeRole = "";

  function releasePrompt() {
    promptActive = false;
    if (promptResetTimer) clearTimeout(promptResetTimer);
    promptResetTimer = null;
  }

  function nextPage(session, needsOnboarding) {
    const role = session.role;
    if (role === "COLLECTOR") return { href: "./collector-dashboard.html" };
    if (needsOnboarding || !session.user?.address) {
      return { href: "./household-onboarding.html?role=" + role.toLowerCase() };
    }
    return { href: "./household-dashboard.html" };
  }

  function showError(message) {
    if (!activeMessage) return;
    activeMessage.textContent = message;
    activeMessage.classList.add("text-red-600");
  }

  function initializeGoogle() {
    if (initialized) return;
    const api = window.RecycleConnectAPI;
    window.google.accounts.id.initialize({
      client_id: api.googleClientId,
      callback: async (credentialResponse) => {
        if (promptResetTimer) clearTimeout(promptResetTimer);
        promptResetTimer = null;
        const messageElement = activeMessage;
        try {
          if (!credentialResponse?.credential) throw new Error("Google did not return a sign-in credential. Please try again.");
          if (messageElement) messageElement.textContent = "Signing in…";
          const result = await api.signInWithGoogle(credentialResponse.credential, activeRole);
          const destination = nextPage(result.session, result.is_new_user || result.is_new_role);
          if (result.session.role === "COLLECTOR") {
            destination.href = "./collector-dashboard.html";
            try {
              const status = await api.collectors.profile();
              if (status.registration_status === "APPROVED" && (status.kyc_review_status || status.kyc_status) === "APPROVED") {
                destination.href = "./collector-home-dashboard.html";
              }
            } catch (_) {
              // Authentication succeeded; the verification screen can retry its own status request.
            }
          }
          if (destination.message) {
            if (messageElement) messageElement.textContent = destination.message;
            releasePrompt();
            return;
          }
          window.location.href = destination.href;
        } catch (error) {
          releasePrompt();
          if (messageElement) {
            messageElement.textContent = error.message || "Google sign-in failed. Please try again.";
            messageElement.classList.add("text-red-600");
          }
        }
      }
    });
    initialized = true;
  }

  function showPrompt() {
    if (!window.google?.accounts?.id) {
      promptActive = false;
      showError("Google sign-in could not load. Check your connection and try again.");
      return;
    }
    initializeGoogle();
    if (promptActive) return;
    promptActive = true;
    promptResetTimer = setTimeout(releasePrompt, 60000);
    try {
      // FedCM owns the prompt lifecycle; the old One Tap status callbacks are deprecated.
      window.google.accounts.id.prompt();
    } catch (error) {
      releasePrompt();
      showError(error.message || "Google sign-in could not start. Please try again.");
    }
  }

  window.startRecycleConnectGoogleSignIn = (messageElement, selectedRole) => {
    activeMessage = messageElement;
    activeRole = selectedRole;
    const api = window.RecycleConnectAPI;
    if (!api?.googleClientId) {
      showError("Google sign-in is not configured. Add the OAuth client ID in src/js/config/config.js.");
      return;
    }
    if (window.google?.accounts?.id) {
      showPrompt();
    } else {
      let script = document.querySelector('script[data-google-identity]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        script.dataset.googleIdentity = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", showPrompt, { once: true });
      script.addEventListener("error", () => {
        releasePrompt();
        showError("Google sign-in could not load. Check your connection and try again.");
      }, { once: true });
    }
  };
})();
