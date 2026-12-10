(() => {
  const api = window.RecycleConnectAPI;
  const session = api.session();
  if (!session.authenticated || session.role !== "ADMIN") {
    location.replace("../admin/");
    return;
  }
  const $ = (id) => document.getElementById(id);
  const notice = $("admin-users-notice");
  const show = (message, isError = false) => {
    notice.textContent = message;
    notice.classList.toggle("text-red-600", isError);
  };

  function addText(parent, tag, value, className = "") {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    parent.appendChild(node);
    return node;
  }

  async function loadAccounts() {
    const list = $("admin-users-list");
    list.textContent = "Loading accounts…";
    try {
      const [data, audit] = await Promise.all([api.admin.users(), api.admin.moderationHistory()]);
      list.replaceChildren();
      for (const user of data.users || []) {
        const row = document.createElement("article");
        row.className = "grid gap-3 p-5 md:grid-cols-[1fr_auto] md:items-center";
        const details = document.createElement("div");
        addText(details, "h3", user.full_name || "Unnamed account", "font-semibold text-slate-900");
        addText(details, "p", `${user.email || "No email"}${user.phone ? ` · ${user.phone}` : ""}`, "mt-1 text-sm text-slate-600");
        const roles = Array.isArray(user.account_roles) && user.account_roles.length ? user.account_roles : [user.role];
        addText(details, "p", `Role: ${roles.join(", ")} · Created ${new Date(user.created_at).toLocaleDateString("en-NG")}`, "mt-1 text-xs text-slate-500");
        if (user.is_suspended) {
          addText(details, "p", `Suspended${user.suspension_reason ? `: ${user.suspension_reason}` : ""}`, "mt-2 text-sm font-medium text-red-700");
        }
        row.appendChild(details);
        const actions = document.createElement("div");
        actions.className = "flex flex-col gap-2 sm:flex-row sm:items-center";
        if (user.is_suspended) {
          const restore = document.createElement("button");
          restore.type = "button"; restore.textContent = "Restore account";
          restore.className = "rounded-lg border border-green-200 px-4 py-2 text-sm font-semibold text-green-800 hover:bg-green-50";
          restore.addEventListener("click", async () => {
            if (!window.confirm(`Restore access for ${user.full_name || user.email}?`)) return;
            try { await api.admin.setSuspension(user.id, false); show("Account restored."); await loadAccounts(); }
            catch (error) { show(error.message, true); }
          });
          actions.appendChild(restore);
          const purge = document.createElement("button");
          purge.type = "button"; purge.textContent = "Delete test account permanently";
          purge.className = "rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50";
          purge.addEventListener("click", async () => {
            const reasonText = window.prompt("Why is this disposable test account being deleted? (5–500 characters)");
            if (reasonText === null) return;
            if (reasonText.trim().length < 5) { show("Enter a reason of at least 5 characters.", true); return; }
            const emailConfirmation = window.prompt(`This permanently deletes the account, owned pickups, disputes, wallet entries, and KYC/profile data. Pickups assigned to this person for other households remain, with the collector assignment cleared. Enter the exact email to confirm: ${user.email}`);
            if (emailConfirmation === null) return;
            if (emailConfirmation.trim().toLowerCase() !== String(user.email || "").toLowerCase()) { show("The email did not match; account was not deleted.", true); return; }
            if (!window.confirm("Permanently delete this suspended test account? This cannot be undone.")) return;
            purge.disabled = true;
            try {
              const result = await api.admin.purgeUser(user.id, reasonText.trim(), emailConfirmation.trim());
              show(result.storage_cleanup_complete ? "Test account permanently deleted and recorded." : "Account deleted; one or more private files need cleanup in Supabase Storage.");
              await loadAccounts();
            } catch (error) { show(error.message || "Could not delete this account.", true); purge.disabled = false; }
          });
          actions.appendChild(purge);
        } else {
          const reason = document.createElement("input");
          reason.type = "text"; reason.maxLength = 500; reason.minLength = 5;
          reason.placeholder = "Reason for suspension (required)";
          reason.setAttribute("aria-label", `Reason for suspending ${user.full_name || user.email}`);
          reason.className = "min-w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm";
          const suspend = document.createElement("button");
          suspend.type = "button"; suspend.textContent = "Suspend account";
          suspend.className = "rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50";
          suspend.addEventListener("click", async () => {
            if (reason.value.trim().length < 5) { show("Enter a reason of at least 5 characters.", true); reason.focus(); return; }
            if (!window.confirm(`Suspend ${user.full_name || user.email}? They will lose access until restored.`)) return;
            try { await api.admin.setSuspension(user.id, true, reason.value.trim()); show("Account suspended and action recorded."); await loadAccounts(); }
            catch (error) { show(error.message, true); }
          });
          actions.append(reason, suspend);
        }
        row.appendChild(actions);
        list.appendChild(row);
      }
      if (!data.users?.length) addText(list, "p", "No non-admin accounts found.", "p-5 text-sm text-slate-500");

      const historyList = $("admin-moderation-history");
      historyList.replaceChildren();
      for (const action of audit.history || []) {
        const row = document.createElement("article"); row.className = "grid gap-1 p-4 sm:grid-cols-[1fr_auto]";
        const labels = { REMOVE_PICKUP: "Removed scheduled pickup", PURGE_PICKUP: "Permanently deleted test pickup", DELETE_USER: "Permanently deleted account", SUSPEND: "Suspended account", RESTORE: "Restored account" };
        const label = labels[action.action] || action.action;
        addText(row, "strong", `${label}: ${action.target_label || action.target_id}`, "text-sm text-slate-900");
        addText(row, "span", new Date(action.created_at).toLocaleString("en-NG"), "text-xs text-slate-500 sm:text-right");
        addText(row, "p", `By ${action.admin_name || "Admin"} · ${action.reason}`, "text-sm text-slate-600 sm:col-span-2");
        historyList.appendChild(row);
      }
      if (!audit.history?.length) addText($("admin-moderation-history"), "p", "No moderation actions have been recorded.", "p-5 text-sm text-slate-500");
      show("Accounts and moderation history loaded from the database.");
    } catch (error) {
      list.textContent = error.message || "Could not load account records.";
      show(error.message || "Could not load account records.", true);
    }
  }

  $("admin-users-logout").addEventListener("click", () => { api.signOut(); location.replace("../admin/"); });
  loadAccounts();
})();
