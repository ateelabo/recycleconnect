(() => {
  const api = window.RecycleConnectAPI;
  const page = location.pathname.split("/").pop();
  const $ = (id) => document.getElementById(id);
  const show = (node, message, error = false) => {
    if (!node) return;
    node.textContent = message;
    node.classList.toggle("text-red-700", error);
  };
  const requireAdmin = () => {
    const current = api.session();
    if (!current.authenticated || current.role !== "ADMIN") {
      location.replace("../admin/");
      return false;
    }
    return true;
  };
  const signOut = () => {
    api.signOut();
    location.replace("../admin/");
  };
  const safeImageUrl = (value) => {
    if (typeof value !== "string") return "";
    const trimmed = value.trim();
    return /^data:image\//i.test(trimmed) || /^https?:\/\//i.test(trimmed) ? trimmed : "";
  };
  const addImagePanel = (parent, title, value) => {
    const section = document.createElement("section");
    section.className = "rounded-xl border border-slate-200 bg-slate-50 p-3";
    const heading = document.createElement("h4");
    heading.className = "text-sm font-semibold text-slate-800";
    heading.textContent = title;
    section.appendChild(heading);
    const url = safeImageUrl(value);
    if (url && /\.pdf(?:[?#]|$)/i.test(url)) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "mt-2 flex h-56 items-center justify-center rounded-lg bg-slate-100 px-4 text-center text-sm font-semibold text-green-800 underline";
      link.textContent = "Open private PDF (link expires shortly)";
      section.appendChild(link);
    } else if (url) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "mt-2 block overflow-hidden rounded-lg bg-slate-200";
      const image = document.createElement("img");
      image.src = url;
      image.alt = title;
      image.loading = "lazy";
      image.className = "h-56 w-full object-contain";
      link.appendChild(image);
      section.appendChild(link);
    } else {
      const note = document.createElement("p");
      note.className = "mt-2 flex h-56 items-center justify-center rounded-lg bg-slate-100 px-4 text-center text-sm text-slate-500";
      note.textContent = "No image was included in this submission.";
      section.appendChild(note);
    }
    parent.appendChild(section);
  };

  if (page === "admin-collectors.html") {
    if (!requireAdmin()) return;
    $("admin-logout")?.addEventListener("click", signOut);
    const notice = $("collectors-notice");
    const signupList = $("pending-signups");
    const kycList = $("pending-kyc");
    const signupCountLabel = $("signup-review-count");
    const kycCountLabel = $("kyc-review-count");
    const historyList = $("collector-review-history");
    let reviewQueueLoading = false;
    const loadCollectors = async () => {
      if (reviewQueueLoading) return;
      reviewQueueLoading = true;
      show(notice, "Loading collector accounts…");
      try {
        const result = await api.admin.pendingCollectors();
        signupList.replaceChildren();
        kycList.replaceChildren();
        const collectors = result.pending_collectors || [];
        const signupCollectors = collectors.filter((collector) => (collector.registration_status || "APPROVED") === "PENDING");
        const kycCollectors = collectors.filter((collector) => (collector.registration_status || "APPROVED") !== "PENDING");
        signupCountLabel.textContent = `${signupCollectors.length} awaiting review`;
        kycCountLabel.textContent = `${kycCollectors.filter((collector) => collector.kyc_review_status === "PENDING").length} awaiting review`;
        for (const collector of collectors) {
          const applicationStatus = collector.kyc_status || "NOT_SUBMITTED";
          const registrationStatus = collector.registration_status || "APPROVED";
          const kycReviewStatus = collector.kyc_review_status || applicationStatus;
          const evidenceAvailable = typeof collector.evidence_available === "boolean"
            ? collector.evidence_available
            : Boolean(collector.id_doc_url && collector.live_selfie_url && collector.vehicle_photo_url);
          const card = document.createElement("article");
          card.className = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
          const head = document.createElement("div");
          head.className = "flex flex-wrap items-start justify-between gap-3";
          const identity = document.createElement("div");
          const name = document.createElement("h2");
          name.className = "text-lg font-bold text-slate-900";
          name.textContent = collector.full_name || "Collector";
          const contact = document.createElement("p");
          contact.className = "mt-1 text-sm text-slate-600";
          contact.textContent = [collector.email, collector.phone, collector.address].filter(Boolean).join(" · ");
          const phoneState = document.createElement("p");
          phoneState.className = "mt-1 text-xs text-slate-500";
          phoneState.textContent = collector.phone
            ? `Contact number supplied${collector.phone_verified ? " · marked verified" : " · not SMS-verified; review manually"}`
            : "No contact number supplied; ask the collector to add one before accepting signup.";
          identity.append(name, contact, phoneState);
          const status = document.createElement("span");
          status.className = registrationStatus === "PENDING" || kycReviewStatus === "PENDING"
            ? "rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800"
            : "rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800";
          status.textContent = registrationStatus === "PENDING" ? "Signup review" : kycReviewStatus === "CHANGES_REQUESTED" ? "Waiting for collector update" : "KYC review";
          head.append(identity, status);
          card.appendChild(head);
          if (registrationStatus === "PENDING") {
            const info = document.createElement("p");
            info.className = "mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600";
            info.textContent = "First review: check the signup details and contact number. This is a manual contact review, not proof of phone ownership. Accepting this step only unlocks the collector's KYC form; pickup access stays locked.";
            card.appendChild(info);
            const actions = document.createElement("div"); actions.className = "mt-4 flex flex-wrap gap-2";
            for (const action of ["APPROVE", "REJECT"]) {
              const button = document.createElement("button"); button.type = "button";
              button.className = action === "APPROVE" ? "rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800" : "rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50";
              button.textContent = action === "APPROVE"
                ? collector.phone ? "Accept signup" : "Phone required to accept"
                : "Decline signup";
              if (action === "APPROVE" && !collector.phone) {
                button.disabled = true;
                button.title = "The collector must add their contact number in Profile before signup can be accepted.";
                button.setAttribute("aria-label", "Accept signup disabled: collector contact number is missing");
                button.classList.add("cursor-not-allowed", "opacity-60");
              }
              button.addEventListener("click", async () => {
                const reason = action === "REJECT" ? window.prompt("Reason for declining this collector signup:") : null;
                if (action === "REJECT" && reason === null) return;
                if (action === "REJECT" && reason.trim().length < 5) { show(notice, "Enter a decline reason of at least 5 characters.", true); return; }
                if (!window.confirm(action === "APPROVE" ? `Accept ${collector.full_name || "this collector"}'s signup and unlock KYC?` : `Decline ${collector.full_name || "this collector"}'s signup?`)) return;
                button.disabled = true;
                try {
                  await api.admin.reviewCollectorRegistration(collector.id, action, reason?.trim());
                  show(notice, action === "APPROVE" ? "Signup accepted. The collector can now submit KYC." : "Signup declined and recorded.");
                  await loadCollectors();
                } catch (error) { show(notice, error.message || "Could not review collector signup.", true); button.disabled = false; }
              });
              actions.appendChild(button);
            }
            card.appendChild(actions);
            signupList.appendChild(card);
            continue;
          }

          if (kycReviewStatus === "CHANGES_REQUESTED") {
            const info = document.createElement("p");
            info.className = "mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900";
            info.textContent = `Sent back to the collector; waiting for an updated submission.${collector.kyc_review_reason ? ` Admin note: ${collector.kyc_review_reason}` : ""}`;
            card.appendChild(info); kycList.appendChild(card); continue;
          }

          if (kycReviewStatus !== "PENDING") {
            const info = document.createElement("p"); info.className = "mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600";
            info.textContent = "Signup was accepted. Waiting for the collector to submit their KYC.";
            card.appendChild(info); kycList.appendChild(card); continue;
          }

          const idType = document.createElement("p");
          idType.className = "mt-2 text-sm font-medium text-slate-700";
          idType.textContent = `${collector.id_doc_type || "Identity document"} · NIN ${collector.nin_number || "not supplied"}${collector.kyc_revision > 1 ? ` · Updated submission #${collector.kyc_revision}` : ""}`;
          const vehiclePlate = document.createElement("p");
          vehiclePlate.className = "mt-1 text-sm text-slate-700";
          vehiclePlate.textContent = `Vehicle: ${collector.vehicle_make_model || "make/model not supplied"}${collector.vehicle_color ? ` · ${collector.vehicle_color}` : ""} · Plate: ${collector.vehicle_plate_number || "not supplied"}${collector.plate_color ? ` · ${collector.plate_color}` : ""}`;
          identity.append(idType, vehiclePlate);
          const comparison = document.createElement("div");
          comparison.className = "mt-4 grid gap-3 sm:grid-cols-2";
          addImagePanel(comparison, "Submitted ID document", collector.id_doc_url);
          addImagePanel(comparison, "Live selfie", collector.live_selfie_url);
          addImagePanel(comparison, "Vehicle photo", collector.vehicle_photo_url);
          if (!evidenceAvailable) {
            const evidenceWarning = document.createElement("p");
            evidenceWarning.className = "mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2";
            evidenceWarning.textContent = "Private verification files could not all be opened. Check the backend Supabase Storage configuration before approving this application.";
            comparison.appendChild(evidenceWarning);
          }
          const guarantor = document.createElement("p");
          guarantor.className = "mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600";
          guarantor.textContent = `Guarantor: ${collector.guarantor_name || "—"} · ${collector.guarantor_relationship || "relationship not supplied"} · ${collector.guarantor_phone || "phone not supplied"}`;
          const actions = document.createElement("div");
          actions.className = "mt-4 flex flex-wrap gap-2";
          for (const action of ["APPROVE", "REQUEST_CHANGES", "REJECT"]) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = action === "APPROVE"
              ? "rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
              : "rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50";
            button.textContent = action === "APPROVE"
              ? collector.kyc_revision > 1 ? "Approve updated KYC" : "Approve KYC"
              : action === "REQUEST_CHANGES" ? "Request corrections" : "Decline KYC";
            if (action === "APPROVE" && !evidenceAvailable) {
              button.disabled = true;
              button.title = "All private verification files must be available before approval.";
            }
            button.addEventListener("click", async () => {
              const reason = action === "APPROVE" ? null : window.prompt(action === "REQUEST_CHANGES" ? "Tell the collector what to correct:" : "Reason for declining this KYC:");
              if (action !== "APPROVE" && reason === null) return;
              if (action !== "APPROVE" && reason.trim().length < 5) { show(notice, "Enter a reason of at least 5 characters.", true); return; }
              const prompt = action === "APPROVE"
                ? `Approve ${collector.full_name || "this collector"}'s KYC and unlock pickup access?`
                : action === "REQUEST_CHANGES" ? `Send ${collector.full_name || "this collector"}'s KYC back for correction?` : `Decline ${collector.full_name || "this collector"}'s KYC?`;
              if (!window.confirm(prompt)) return;
              button.disabled = true;
              try {
                const response = await api.admin.verifyCollector(collector.id, action, reason?.trim());
                show(notice, action === "APPROVE"
                  ? `${collector.kyc_revision > 1 ? "Updated KYC approved" : "Collector approved"}${response.badge_id ? ` · badge ${response.badge_id}` : ""}.`
                  : action === "REQUEST_CHANGES" ? "KYC sent back to the collector with your correction note." : "Collector KYC declined.");
                await loadCollectors();
              } catch (error) {
                show(notice, error.message || "Could not update collector verification.", true);
                button.disabled = false;
              }
            });
            actions.appendChild(button);
          }
          card.append(comparison, guarantor, actions);
          kycList.appendChild(card);
        }
        if (!signupCollectors.length) {
          const empty = document.createElement("p");
          empty.className = "rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500";
          empty.textContent = "No new collector signups are waiting for review.";
          signupList.appendChild(empty);
        }
        if (!kycCollectors.length) {
          const empty = document.createElement("p");
          empty.className = "rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500";
          empty.textContent = "No submitted KYC applications are waiting for review.";
          kycList.appendChild(empty);
        }
        const kycPendingCount = kycCollectors.filter((collector) => collector.kyc_review_status === "PENDING").length;
        show(notice, `${signupCollectors.length} signup review${signupCollectors.length === 1 ? "" : "s"} · ${kycPendingCount} submitted KYC review${kycPendingCount === 1 ? "" : "s"} awaiting action.`);
      } catch (error) {
        signupList.replaceChildren();
        kycList.replaceChildren();
        show(notice, error.message || "Could not load pending collectors.", true);
      } finally {
        reviewQueueLoading = false;
      }

      if (historyList) {
        try {
          const result = await api.admin.collectorHistory();
          historyList.replaceChildren();
          for (const item of result.history || []) {
            const card = document.createElement("article");
            card.className = "rounded-xl border border-slate-200 bg-slate-50 p-4";
            const title = document.createElement("h3");
            title.className = "font-semibold text-slate-900";
            title.textContent = item.full_name || "Collector";
            const decision = document.createElement("p");
            decision.className = item.action === "APPROVED"
              ? "mt-1 text-sm font-semibold text-green-800"
              : item.action === "CHANGES_REQUESTED"
                ? "mt-1 text-sm font-semibold text-amber-800"
                : "mt-1 text-sm font-semibold text-red-700";
            decision.textContent = item.stage === "REGISTRATION"
              ? item.action === "APPROVED" ? "Signup accepted" : "Signup declined"
              : item.action === "APPROVED" ? `${item.kyc_revision > 1 ? `Updated KYC #${item.kyc_revision} approved` : "KYC approved"}${item.badge_id ? ` · ${item.badge_id}` : ""}`
                : item.action === "CHANGES_REQUESTED" ? "KYC sent back for changes" : "KYC declined";
            const meta = document.createElement("p");
            meta.className = "mt-1 text-sm text-slate-600";
            const reviewedDate = item.reviewed_at ? new Date(item.reviewed_at).toLocaleString() : "Date unavailable";
            meta.textContent = [item.stage === "REGISTRATION" ? "Signup review" : "KYC review", item.email, reviewedDate, item.reviewed_by ? `by ${item.reviewed_by}` : "Admin unavailable", item.reason].filter(Boolean).join(" · ");
            card.append(title, decision, meta);
            historyList.appendChild(card);
          }
          if (!result.history?.length) {
            const empty = document.createElement("p");
            empty.className = "text-sm text-slate-500";
            empty.textContent = "No collector review decisions recorded yet.";
            historyList.appendChild(empty);
          }
        } catch (error) {
          historyList.replaceChildren();
          const failure = document.createElement("p");
          failure.className = "text-sm text-red-700";
          failure.textContent = error.message || "Review history is unavailable. Apply the verification-history migration and refresh.";
          historyList.appendChild(failure);
        }
      }
    };
    $("collectors-refresh")?.addEventListener("click", loadCollectors);
    loadCollectors();
    window.setInterval(() => {
      if (!document.hidden) loadCollectors();
    }, 30000);
  }

  if (page === "admin-dispute.html") {
    if (!requireAdmin()) return;
    $("admin-logout")?.addEventListener("click", signOut);
    const notice = $("disputes-notice");
    const list = $("admin-disputes");
    const loadDisputes = async () => {
      show(notice, "Loading disputes…");
      try {
        const result = await api.admin.disputes();
        list.replaceChildren();
        for (const dispute of result.disputes || []) {
          const card = document.createElement("article");
          card.className = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
          const heading = document.createElement("div");
          heading.className = "flex flex-wrap items-start justify-between gap-3";
          const title = document.createElement("div");
          const name = document.createElement("h2");
          name.className = "text-lg font-bold text-slate-900";
          name.textContent = `Dispute · ${String(dispute.id || "").slice(0, 8) || "Pending"}`;
          const reason = document.createElement("p");
          reason.className = "mt-1 text-sm text-slate-600";
          reason.textContent = dispute.reason || "No dispute reason was supplied.";
          title.append(name, reason);
          const status = document.createElement("span");
          const pending = dispute.admin_resolution === "PENDING";
          status.className = pending
            ? "rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800"
            : "rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800";
          status.textContent = dispute.admin_resolution || "PENDING";
          heading.append(title, status);
          const details = document.createElement("div");
          details.className = "mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4";
          const weights = typeof dispute.weights_json === "string"
            ? (() => { try { return JSON.parse(dispute.weights_json); } catch { return {}; } })()
            : (dispute.weights_json || {});
          const weightSummary = Object.entries(weights).map(([material, kg]) => `${material}: ${kg} kg`).join(" · ") || "Weight details unavailable";
          for (const [label, value] of [
            ["Total weight", dispute.total_kg == null ? "—" : `${dispute.total_kg} kg`],
            ["Payout", dispute.total_payout == null ? "—" : `₦${Number(dispute.total_payout).toLocaleString("en-NG")}`],
            ["Materials", weightSummary],
            ["Collector ID", dispute.collector_id || "—"]
          ]) {
            const item = document.createElement("div");
            item.className = "rounded-xl bg-slate-50 p-3";
            const caption = document.createElement("p"); caption.className = "text-xs text-slate-500"; caption.textContent = label;
            const data = document.createElement("p"); data.className = "mt-1 break-words text-sm font-semibold text-slate-800"; data.textContent = value;
            item.append(caption, data); details.appendChild(item);
          }
          const evidenceUrl = safeImageUrl(dispute.scale_photo_url);
          const evidence = document.createElement("div");
          evidence.className = "mt-4";
          if (evidenceUrl) {
            const image = document.createElement("img");
            image.src = evidenceUrl; image.alt = "Scale evidence for this dispute"; image.loading = "lazy";
            image.className = "max-h-72 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain";
            evidence.appendChild(image);
          } else {
            const note = document.createElement("p"); note.className = "rounded-xl bg-slate-50 p-3 text-sm text-slate-500"; note.textContent = "No scale photo was attached to this dispute."; evidence.appendChild(note);
          }
          const actions = document.createElement("div"); actions.className = "mt-4 flex flex-wrap items-center gap-2";
          const select = document.createElement("select"); select.className = "rounded-lg border border-slate-300 bg-white p-2 text-sm";
          [["APPROVE", "Uphold logged payout"], ["ADJUST", "Adjust payout"], ["SUSPEND", "Suspend collector"]].forEach(([value, label]) => select.add(new Option(label, value)));
          const amount = document.createElement("input"); amount.type = "number"; amount.min = "0"; amount.step = "1"; amount.placeholder = "Adjusted payout (₦)"; amount.className = "hidden w-48 rounded-lg border border-slate-300 p-2 text-sm";
          select.addEventListener("change", () => amount.classList.toggle("hidden", select.value !== "ADJUST"));
          const resolve = document.createElement("button"); resolve.type = "button"; resolve.className = "rounded-xl bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"; resolve.textContent = "Resolve dispute"; resolve.disabled = !pending;
          if (!pending) resolve.classList.add("cursor-not-allowed", "opacity-50");
          resolve.addEventListener("click", async () => {
            if (select.value === "ADJUST" && (!amount.value || !Number.isInteger(Number(amount.value)) || Number(amount.value) < 0)) {
              show(notice, "Enter a whole-number payout of zero or more.", true); return;
            }
            if (!window.confirm("Save this dispute resolution?")) return;
            resolve.disabled = true;
            try {
              await api.admin.resolveDispute(dispute.id, select.value, select.value === "ADJUST" ? Number(amount.value) : undefined);
              show(notice, "Dispute resolved."); await loadDisputes();
            } catch (error) {
              show(notice, error.message || "Could not resolve this dispute.", true);
              resolve.disabled = false;
            }
          });
          if (pending) actions.append(select, amount, resolve);
          const purgeTestDispute = document.createElement("button");
          purgeTestDispute.type = "button";
          purgeTestDispute.className = "rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50";
          purgeTestDispute.textContent = "Delete dispute";
          purgeTestDispute.title = "Deletes only the dispute record; its pickup and wallet remain unchanged.";
          purgeTestDispute.addEventListener("click", async () => {
            if (!window.confirm("Delete only this dispute record? Its pickup and wallet entries will remain, and the deletion will be recorded.")) return;
            purgeTestDispute.disabled = true;
            try {
              await api.admin.purgeDispute(dispute.id);
              show(notice, "Dispute deleted and recorded. Pickup and wallet were left unchanged.");
              await loadDisputes();
            } catch (error) { show(notice, error.message || "Could not delete this dispute.", true); purgeTestDispute.disabled = false; }
          });
          actions.appendChild(purgeTestDispute);
          card.append(heading, details, evidence, actions);
          list.appendChild(card);
        }
        if (!result.disputes?.length) show(notice, "No disputes have been recorded.");
        else show(notice, `${result.disputes.length} dispute${result.disputes.length === 1 ? "" : "s"} loaded.`);
      } catch (error) {
        list.replaceChildren();
        show(notice, error.message || "Could not load disputes.", true);
      }
    };
    $("disputes-refresh")?.addEventListener("click", loadDisputes);
    loadDisputes();
  }
})();
