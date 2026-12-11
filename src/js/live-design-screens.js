(() => {
  const api = window.RecycleConnectAPI;
  const page = location.pathname.split("/").pop();
  const $ = (id) => document.getElementById(id);
  const session = api.session();
  const statusLabel = (status) => ({
    SCHEDULED: "Scheduled", EN_ROUTE: "Collector en route", ARRIVED: "Collector arrived",
    COMPLETED: "Completed", DISPUTED: "Disputed", SKIPPED: "Skipped"
  }[status] || status || "Status unavailable");
  const money = (value) => "₦" + Number(value || 0).toLocaleString("en-NG");
  const dateText = (value) => value ? new Date(value).toLocaleString("en-NG", {
    weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit"
  }) : "Not scheduled";
  const notice = (id, message, error = false) => {
    const node = $(id);
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("text-red-700", error);
    node.classList.toggle("text-red-600", error);
  };
  const requireRole = (...roles) => {
    if (!session.authenticated || !roles.includes(session.role)) {
      location.replace("./login.html?role=" + encodeURIComponent(roles[0] === "COLLECTOR" ? "Collector" : "Household"));
      return false;
    }
    return true;
  };
  const infoRow = (label, value) => {
    const row = document.createElement("div"); row.className = "rc-info-row";
    const caption = document.createElement("span"); caption.textContent = label;
    const data = document.createElement("strong"); data.textContent = value;
    row.append(caption, data); return row;
  };
  const noticeBox = (message) => {
    const box = document.createElement("p"); box.className = "rc-small-note"; box.textContent = message; return box;
  };

  if (page === "collector-home-dashboard.html") {
    if (!requireRole("COLLECTOR")) return;
    const pinsNode = $("collector-pickups");
    const ratesNode = $("collector-rates");
    const metricsNode = $("collector-metrics");
    const greeting = $("collector-greeting");
    let loadingDashboard = false;
    const load = async () => {
      if (loadingDashboard) return;
      loadingDashboard = true;
      if (pinsNode) pinsNode.textContent = "Loading pickup queue…";
      try {
        const [result, rateResult, summary, profileResult] = await Promise.all([
          api.collectors.mapPins(""), api.rates.list(), api.collectors.summary(),
          api.users.getProfile().catch(() => ({ user: null }))
        ]);
        const collectorName = profileResult.user?.full_name || session.name || "Collector";
        if (greeting) greeting.textContent = `Hi, ${collectorName.split(" ")[0]} · Your live pickup queue`;
        const pins = result.pins || [];
        if (metricsNode) {
          metricsNode.replaceChildren();
          const metrics = [
            [pins.length, "Open pickups"],
            [pins.filter((p) => p.status === "EN_ROUTE").length, "En route"],
            [summary.completed_pickups || 0, "Completed pickups"],
            [`${Number(summary.collected_kg || 0).toLocaleString("en-NG")} kg`, "Collected"]
          ];
          metrics.forEach(([value, label]) => {
            const card = document.createElement("div"); card.className = "rc-metric";
            const count = document.createElement("strong"); count.textContent = value;
            const text = document.createElement("span"); text.textContent = label;
            card.append(count, text); metricsNode.appendChild(card);
          });
        }
        if (pinsNode) {
          pinsNode.replaceChildren();
          pins.forEach((pin) => {
            const card = document.createElement("article"); card.className = "rc-card rc-soft-card";
            const title = document.createElement("h2"); title.textContent = statusLabel(pin.status);
            card.append(title, infoRow("Pickup time", dateText(pin.scheduled_date)), infoRow("Address", pin.address || "Address unavailable"));
            if (Number.isFinite(Number(pin.lat)) && Number.isFinite(Number(pin.lng))) {
              const map = document.createElement("a"); map.className = "rc-button secondary block small";
              map.href = `https://www.google.com/maps?q=${encodeURIComponent(`${pin.lat},${pin.lng}`)}`;
              map.target = "_blank"; map.rel = "noopener noreferrer"; map.textContent = "Open pickup location"; card.appendChild(map);
            }
            const action = document.createElement("button"); action.type = "button"; action.className = "rc-button block";
            if (pin.status === "SCHEDULED") action.textContent = "Start route";
            else if (pin.status === "EN_ROUTE") action.textContent = "Mark arrived";
            else { action.textContent = "Record weights"; action.addEventListener("click", () => { location.href = "./collector-collection-confirm.html"; }); card.appendChild(action); pinsNode.appendChild(card); return; }
            action.addEventListener("click", async () => {
              action.disabled = true;
              try {
                await api.collectors.updatePickupStatus(pin.pickup_id, pin.status === "SCHEDULED" ? "EN_ROUTE" : "ARRIVED");
                await load();
              } catch (error) { notice("collector-notice", error.message, true); action.disabled = false; }
            });
            card.appendChild(action); pinsNode.appendChild(card);
          });
          if (!pins.length) pinsNode.appendChild(noticeBox("No pickup requests are available from the backend."));
        }
      const activityNode = $("collector-recent-activity");
      if (activityNode) {
        activityNode.replaceChildren();
        (summary.recent || []).forEach((pickup) => {
          const item = document.createElement("div"); item.className = "rc-activity-row";
          const details = document.createElement("div");
          const date = document.createElement("strong");
          date.textContent = new Date(pickup.scheduled_date).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
          const status = document.createElement("span"); status.textContent = statusLabel(pickup.status);
          details.append(date, status);
          const weight = document.createElement("b"); weight.textContent = `${Number(pickup.total_kg || 0).toLocaleString("en-NG")} kg`;
          item.append(details, weight); activityNode.appendChild(item);
        });
        if (!summary.recent?.length) activityNode.appendChild(noticeBox("No completed pickups are recorded for your account yet."));
      }
        if (ratesNode) {
          ratesNode.replaceChildren();
          (rateResult.rates || []).forEach((rate) => ratesNode.appendChild(infoRow(rate.material, `${money(rate.rate_per_kg)}/kg`)));
          if (!rateResult.rates?.length) ratesNode.appendChild(noticeBox("No material rates are currently available."));
        }
        notice("collector-notice", "Pickup queue and material rates are up to date.");
      } catch (error) {
        if (pinsNode) pinsNode.textContent = error.message;
        if (ratesNode) ratesNode.textContent = "Rates unavailable.";
        notice("collector-notice", error.message || "Could not load collector data.", true);
      } finally {
        loadingDashboard = false;
      }
    };
    $("collector-refresh")?.addEventListener("click", load);
    $("collector-home-logout")?.addEventListener("click", () => {
      if (confirm("Are you sure you want to log out?")) { api.signOut(); location.href = "./auth-choice.html"; }
    });
    load();
    api.watchLiveData(load, 30000);
  }

  if (page === "collector-notification.html" || page === "collector-onsite-notification.html") {
    if (!requireRole("COLLECTOR")) return;
    const isOnsite = page === "collector-onsite-notification.html";
    const dashboard = $("dispatch-details");
    api.collectors.mapPins("").then((data) => {
      const pins = data.pins || [];
      const visiblePins = isOnsite ? pins.filter((pin) => ["EN_ROUTE", "ARRIVED"].includes(pin.status)) : pins;
      if (!visiblePins.length) {
        dashboard.replaceChildren(noticeBox(isOnsite
          ? "There are no pickups currently en route or awaiting arrival."
          : "There are no available pickups in the dispatch queue."));
        notice("dispatch-notice", "No active pickup data was returned by the backend."); return;
      }
      dashboard.replaceChildren();
      visiblePins.forEach((pin) => {
        const card = document.createElement("article");
        card.className = "rc-card rc-soft-card";
        const heading = document.createElement("h2");
        heading.textContent = statusLabel(pin.status);
        card.append(heading, infoRow("Pickup time", dateText(pin.scheduled_date)),
          infoRow("Address", pin.address || "Address unavailable"),
          infoRow("Materials", (pin.materials || []).join(" · ") || "Not listed"));
        const imageUrl = String(pin.load_photo_url || "").trim();
        if (/^data:image\/(jpeg|png|webp);base64,/i.test(imageUrl) || /^https:\/\//i.test(imageUrl)) {
          const image = document.createElement("img");
          image.src = imageUrl;
          image.alt = "Household pickup photo";
          image.loading = "lazy";
          image.className = "mt-3 max-h-48 w-full rounded-xl object-contain";
          card.appendChild(image);
        }
        if (isOnsite && pin.status === "ARRIVED") {
          const weigh = document.createElement("a");
          weigh.href = "./collector-collection-confirm.html";
          weigh.className = "rc-button block mt-3";
          weigh.textContent = "Record weights";
          card.appendChild(weigh);
        }
        dashboard.appendChild(card);
      });
      notice("dispatch-notice", isOnsite
        ? "Showing live pickup status from the dispatch API."
        : "Showing available pickups from the dispatch API.");
    }).catch((error) => {
      dashboard.replaceChildren(noticeBox(error.message || "Could not load pickup data."));
      notice("dispatch-notice", error.message || "Could not load pickup data.", true);
    });
  }

  if (page === "collection-confirm.html") {
    if (!requireRole("HOUSEHOLD", "ESTATE")) return;
    const content = $("confirmation-details");
    api.pickups.dashboard().then((data) => {
      const pickup = (data.history || []).find((item) => item.confirmation_status === "PENDING");
      if (!pickup) { content.replaceChildren(noticeBox("There is no pickup waiting for confirmation.")); $("confirmation-actions").hidden = true; return; }
      content.replaceChildren(infoRow("Pickup date", dateText(pickup.scheduled_date)),
        infoRow("Total weight", `${Number(pickup.total_kg || 0).toLocaleString("en-NG")} kg`),
        infoRow("Reward credited", money(pickup.total_payout)),
        noticeBox("Per-material weights and collector details are not included in the current dashboard API response."));
      $("confirm-pickup").addEventListener("click", async () => {
        const button = $("confirm-pickup"); button.disabled = true;
        try { await api.pickups.confirm(pickup.id, "THUMBS_UP"); location.href = "./collection-success.html"; }
        catch (error) { notice("confirmation-notice", error.message, true); button.disabled = false; }
      });
      $("dispute-pickup").addEventListener("click", () => {
        $("dispute-form").hidden = false;
      });
      $("submit-dispute").addEventListener("click", async () => {
        const reason = $("dispute-reason").value.trim();
        if (!reason) { notice("confirmation-notice", "Add a short reason before submitting the dispute.", true); return; }
        try { await api.pickups.confirm(pickup.id, "THUMBS_DOWN", reason); notice("confirmation-notice", "Dispute sent for admin review."); $("confirmation-actions").hidden = true; }
        catch (error) { notice("confirmation-notice", error.message, true); }
      });
      notice("confirmation-notice", "Pickup details loaded from your account.");
    }).catch((error) => notice("confirmation-notice", error.message || "Could not load pickup confirmation.", true));
  }

  if (page === "collection-success.html") {
    if (!requireRole("HOUSEHOLD", "ESTATE")) return;
    api.pickups.dashboard().then((data) => {
      const pickup = (data.history || []).find((item) => item.confirmation_status === "THUMBS_UP");
      const content = $("success-details"); content.replaceChildren();
      if (!pickup) {
        content.appendChild(noticeBox("No confirmed pickup was found in your account yet."));
        notice("success-notice", "No confirmed pickup was returned by the backend.");
        return;
      }
      content.append(infoRow("Pickup date", dateText(pickup.scheduled_date)),
        infoRow("Total weight", `${Number(pickup.total_kg || 0).toLocaleString("en-NG")} kg`),
        infoRow("Reward credited", money(pickup.total_payout)),
        infoRow("Wallet balance", data.wallet_balance_formatted || money(data.wallet_balance)));
      notice("success-notice", "Showing the confirmed pickup recorded in your account.");
    }).catch((error) => notice("success-notice", error.message || "Could not load the confirmed pickup.", true));
  }

  if (page === "collector-collection-confirm.html") {
    if (!requireRole("COLLECTOR")) return;
    const picker = $("arrived-pickup");
    const materials = $("weight-fields");
    const form = $("weigh-confirm-form");
    let rates = [];
    Promise.all([api.collectors.mapPins(""), api.rates.list()]).then(([pinData, rateData]) => {
      const arrived = (pinData.pins || []).filter((pin) => pin.status === "ARRIVED");
      rates = rateData.rates || [];
      picker.replaceChildren(new Option("Choose an arrived pickup", ""));
      arrived.forEach((pin) => picker.add(new Option(`${pin.address || "Pickup"} · ${dateText(pin.scheduled_date)}`, pin.pickup_id)));
      materials.replaceChildren();
      rates.forEach((rate) => {
        const label = document.createElement("label"); label.className = "rc-form-label";
        label.textContent = `${rate.material} · ${money(rate.rate_per_kg)}/kg`;
        const input = document.createElement("input"); input.className = "rc-weight-input"; input.type = "number";
        input.min = "0"; input.step = "0.01"; input.value = "0"; input.dataset.material = rate.material;
        label.appendChild(input); materials.appendChild(label);
      });
      if (!arrived.length) notice("weigh-notice", "No arrived pickup is ready for weighing.");
      else notice("weigh-notice", `${arrived.length} arrived pickup${arrived.length === 1 ? "" : "s"} loaded.`);
    }).catch((error) => notice("weigh-notice", error.message || "Could not load arrived pickups and rates.", true));
    $("householder-present").addEventListener("change", (event) => { $("scale-photo-field").hidden = event.target.checked; });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const weights = {};
      materials.querySelectorAll("input[data-material]").forEach((input) => {
        const value = Number(input.value);
        if (value > 0) weights[input.dataset.material] = value;
      });
      if (!picker.value) { notice("weigh-notice", "Choose an arrived pickup first.", true); return; }
      if (!Object.keys(weights).length) { notice("weigh-notice", "Enter a weight for at least one material.", true); return; }
      const photoFile = $("scale-photo-file")?.files?.[0];
      if (!$("householder-present").checked && !photoFile) {
        notice("weigh-notice", "Upload a scale photo when the householder is absent.", true); return;
      }
      if (photoFile && photoFile.size > 5 * 1024 * 1024) { notice("weigh-notice", "The scale photo must be 5 MB or smaller.", true); return; }
      const submit = form.querySelector("button[type=submit]"); submit.disabled = true;
      try {
        const scalePhotoPath = photoFile ? (await api.collectors.uploadScalePhoto(picker.value, photoFile)).path : undefined;
        const result = await api.collectors.weighPickup(picker.value, {
          householder_present: $("householder-present").checked,
          scale_photo_path: scalePhotoPath,
          weights
        });
        notice("weigh-notice", `Saved to the database · ${Number(result.total_kg).toLocaleString("en-NG")} kg · ${result.total_payout_formatted || money(result.total_payout)} credited. The household can now confirm the pickup.`);
        form.hidden = true;
      } catch (error) { notice("weigh-notice", error.message || "Could not save weights.", true); submit.disabled = false; }
    });
  }

  if (page === "collector-history.html") {
    if (!session.authenticated || session.role !== "COLLECTOR") { location.replace("./role-selection.html"); return; }
    let currentPage = 1;
    let loadingHistory = false;
    const list = $("collector-history-list");
    const loadHistory = async (requestedPage = 1) => {
      if (loadingHistory) return;
      loadingHistory = true;
      currentPage = requestedPage;
      list.textContent = "Loading pickup records…";
      try {
        const data = await api.collectors.history(currentPage);
        list.replaceChildren();
        (data.history || []).forEach((pickup) => {
          const row = document.createElement("div"); row.className = "rc-activity-row";
          const detail = document.createElement("div");
          const date = document.createElement("strong");
          date.textContent = new Date(pickup.scheduled_date).toLocaleString("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
          const status = document.createElement("span");
          status.textContent = `${statusLabel(pickup.status)} · ${(pickup.materials || []).join(", ") || "Materials not listed"}`;
          detail.append(date, status);
          const totals = document.createElement("div");
          const weight = document.createElement("b"); weight.textContent = `${Number(pickup.total_kg || 0).toLocaleString("en-NG")} kg`;
          const payout = document.createElement("span"); payout.className = "block text-right text-xs text-slate-500"; payout.textContent = money(pickup.total_payout);
          totals.append(weight, payout); row.append(detail, totals); list.appendChild(row);
        });
        if (!data.total) list.appendChild(noticeBox("No pickups have been recorded for this collector account yet."));
        $("collector-history-page").textContent = `Page ${data.page} · ${data.total} pickups`;
        $("collector-history-prev").disabled = data.page <= 1;
        $("collector-history-next").disabled = data.page * data.page_size >= data.total;
        notice("collector-history-notice", "Pickup history loaded from your account.");
      } catch (error) {
        list.replaceChildren(noticeBox(error.message || "Could not load pickup history."));
        notice("collector-history-notice", error.message || "Could not load pickup history.", true);
      } finally {
        loadingHistory = false;
      }
    };
    $("collector-history-prev")?.addEventListener("click", () => loadHistory(currentPage - 1));
    $("collector-history-next")?.addEventListener("click", () => loadHistory(currentPage + 1));
    $("collector-history-logout")?.addEventListener("click", () => {
      if (confirm("Are you sure you want to log out?")) { api.signOut(); location.href = "./auth-choice.html"; }
    });
    loadHistory();
    api.watchLiveData(() => loadHistory(currentPage), 60000);
  }
})();
