(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CODE_KEY = "noel-orga-code";
  const PREFS_KEY = "noel-orga-scores";
  const SUSPECTS = { gribouille: "Gribouille", rudolph: "Rudolph", "madame-noel": "Madame Noël", yeti: "Yéti", "casse-noisette": "Casse-noisette" };
  const SCREENS = { cover: "Couverture", name: "Saisie du nom", briefing: "Avis de recherche", suspects: "Suspects", e1: "Épreuve 1", e2: "Épreuve 2", e3: "Épreuve 3", e4: "Épreuve 4", e5: "Épreuve 5", verdict: "Rapport final", waiting: "Attend la révélation", results: "Voit ses résultats" };
  const BADGE = { ok: "Bonne réponse", part: "Presque", ko: "Raté" };

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
    del: (k) => { try { localStorage.removeItem(k); } catch {} },
  };

  let code = store.get(CODE_KEY) || "";
  let data = null;
  const openIds = new Set();
  let qrFor = "";

  const orga = (fn, args = {}) => rpc(fn, { p_code: code, ...args });

  const showLogin = (msg) => {
    $("#board").hidden = true; $("#login").hidden = false;
    const err = $("#login-error");
    err.hidden = !msg; err.textContent = msg || "";
    $("#code").focus();
  };

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    code = $("#code").value.trim();
    if (!code) return showLogin("Entrez le code.");
    await refresh(true);
  });
  $("#logout").addEventListener("click", () => { store.del(CODE_KEY); code = ""; showLogin(); });

  const showScores = $("#show-scores");
  showScores.checked = store.get(PREFS_KEY) === "1";
  showScores.addEventListener("change", () => { store.set(PREFS_KEY, showScores.checked ? "1" : "0"); render(); });

  const KEY_OPEN = "noel-orga-corrige";
  const keyBox = $("#key-box");
  keyBox.open = store.get(KEY_OPEN) !== "0";
  keyBox.addEventListener("toggle", () => store.set(KEY_OPEN, keyBox.open ? "1" : "0"));

  const time = (ms) => ms ? new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "";
  const dur = (p) => {
    if (!p.startedAt || !p.submittedAt) return "";
    const s = Math.round((p.submittedAt - p.startedAt) / 1000);
    if (s < 0 || s > 12 * 3600) return "";
    return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}`;
  };
  const score = (r) => String(r.score).replace(".", ",") + " / " + r.total;

  const render = () => {
    if (!data) return;
    const players = [...data.players].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const sent = players.filter((p) => p.submittedAt);
    const revealed = data.revealed;
    const visible = revealed || showScores.checked;

    // Invitation + QR : l'adresse du jeu = ce dossier, sans organisateur.html
    const playerUrl = new URL("./", location.href).href;
    $("#invite-url").textContent = playerUrl.replace(/\/$/, "");
    if (qrFor !== playerUrl && window.QRCode) {
      $("#qr").innerHTML = "";
      new QRCode($("#qr"), { text: playerUrl, width: 264, height: 264, colorDark: "#4d0e0b", colorLight: "#ffffff" });
      qrFor = playerUrl;
    }

    $("#st-players").textContent = players.length;
    $("#st-playing").textContent = players.length - sent.length;
    $("#st-sent").textContent = sent.length;

    // Révélation
    const btn = $("#reveal-btn");
    btn.textContent = revealed ? "Cacher à nouveau la solution" : "Révéler le coupable à tous";
    btn.classList.toggle("btn-ghost", revealed);
    $("#reveal-help").textContent = revealed
      ? "La solution est affichée sur tous les téléphones. La cacher rouvre les réponses aux joueurs."
      : `Tous les téléphones afficheront la solution et leur score. Les réponses seront verrouillées.${players.length - sent.length ? ` (${players.length - sent.length} joueur(s) n'ont pas encore envoyé leur rapport.)` : ""}`;
    $("#reveal-card").hidden = !revealed;
    $("#reveal-name").textContent = data.key.culprit.replace(/\.$/, "");
    $("#reveal-motive").textContent = "Mobile : " + data.key.motive;
    $("#reveal-hideout").textContent = "Cachette : " + data.key.hideout;

    // Corrigé complet (toujours visible pour l'organisateur)
    $("#key-culprit").textContent = data.key.culprit.replace(/\.$/, "");
    $("#key-clue").textContent = data.key.clue;
    $("#key-motive").textContent = data.key.motive;
    $("#key-hideout").textContent = data.key.hideout;
    $("#key-steps").innerHTML = (data.solutions || []).map((s) =>
      `<li><b>${esc(s.title)}</b><span>${esc(s.expl)}</span></li>`).join("");

    // Classement
    const ranking = sent.slice().sort((a, b) =>
      b.result.score - a.result.score ||
      (a.submittedAt - (a.startedAt || a.submittedAt)) - (b.submittedAt - (b.startedAt || b.submittedAt)));
    $("#ranking-wrap").hidden = !revealed || !ranking.length;
    $("#ranking").innerHTML = ranking.map((p) => `
      <li><span class="p-name">${esc(p.name)}</span><span class="p-score">${score(p.result)}</span>
      <span class="why">Coupable : ${esc(SUSPECTS[p.answers.culprit] || "—")} · Cachette : ${esc(p.answers.e5 || "—")}${dur(p) ? " · " + dur(p) : ""}</span></li>`).join("");

    // Liste des joueurs
    const list = $("#players");
    if (!players.length) { list.innerHTML = `<li class="empty">Aucun enquêteur pour l'instant. Faites scanner le QR code !</li>`; return; }
    list.innerHTML = players.map((p) => {
      const st = p.submittedAt
        ? `<span class="p-status sent">Rapport envoyé ${time(p.submittedAt)}</span>`
        : `<span class="p-status playing">En cours</span>`;
      const body = visible ? `
        <ol class="corrections">${p.result.items.map((it) => `
          <li class="corr ${it.status}">
            <div class="corr-head"><span class="corr-title">${esc(it.title)}</span><span class="badge">${BADGE[it.status]}</span></div>
            <p class="yours">${it.yours ? esc(it.yours) : "<em>aucune réponse</em>"}</p>
            ${it.status !== "ok" && it.expl ? `<p class="expected">Attendu : ${esc(it.expl)}</p>` : ""}
          </li>`).join("")}
        </ol>
        ${p.answers.e3notes ? `<p class="p-meta" style="margin-top:10px">Notes : ${esc(p.answers.e3notes)}</p>` : ""}`
        : `<p class="p-meta">Cochez « Afficher scores et réponses » pour voir le détail (pensez à ne pas projeter l'écran).</p>`;
      return `
        <li><details class="player" data-id="${esc(p.id)}" ${openIds.has(p.id) ? "open" : ""}>
          <summary>
            <span class="p-name">${esc(p.name)}</span>
            <span class="p-meta">${esc(SCREENS[p.screen] || "—")}${dur(p) ? " · " + dur(p) : ""}</span>
            ${st}
            <span class="p-score">${visible ? score(p.result) : ""}</span>
          </summary>
          <div class="player-body">
            ${body}
            <div class="actions"><button class="btn btn-ghost btn-small" data-delete="${esc(p.id)}" data-name="${esc(p.name)}">Supprimer ce joueur</button></div>
          </div>
        </details></li>`;
    }).join("");
  };

  $("#players").addEventListener("toggle", (e) => {
    const d = e.target.closest("details");
    if (!d) return;
    d.open ? openIds.add(d.dataset.id) : openIds.delete(d.dataset.id);
  }, true);

  $("#players").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-delete]");
    if (!b) return;
    if (!(await popup({ title: `Supprimer ${b.dataset.name} ?`, text: "Ses réponses seront effacées.", ok: "Supprimer", cancel: "Annuler" }))) return;
    await orga("orga_delete_player", { p_id: b.dataset.delete })
      .catch(() => popup({ title: "Suppression impossible", text: "Vérifiez votre connexion internet." }));
    refresh();
  });

  $("#reveal-btn").addEventListener("click", async () => {
    const next = !data.revealed;
    const ask = next
      ? { title: "Révéler le coupable ?", text: "La solution s'affichera sur tous les téléphones et les réponses seront verrouillées.", ok: "Révéler", cancel: "Annuler" }
      : { title: "Cacher la solution ?", text: "Les joueurs pourront de nouveau modifier leurs réponses.", ok: "Cacher", cancel: "Annuler" };
    if (!(await popup(ask))) return;
    try { await orga("orga_reveal", { p_revealed: next }); }
    catch { await popup({ title: "Action impossible", text: "Vérifiez votre connexion internet." }); }
    await refresh();
    if (next) window.scrollTo({ top: 0, behavior: "smooth" });
  });

  $("#reset").addEventListener("click", async () => {
    if (!(await popup({ title: "Commencer une nouvelle partie ?", text: "Tous les joueurs devront ressaisir leur nom. L'ancienne partie est archivée.", ok: "Nouvelle partie", cancel: "Annuler" }))) return;
    try { await orga("orga_reset"); }
    catch { await popup({ title: "Action impossible", text: "Vérifiez votre connexion internet." }); }
    openIds.clear();
    refresh();
  });

  const refresh = async (fromLogin = false) => {
    if (!code) return showLogin();
    try {
      data = await orga("orga_get");
      store.set(CODE_KEY, code);
      $("#login").hidden = true; $("#board").hidden = false;
      render();
    } catch (e) {
      if (e.code === "code") { store.del(CODE_KEY); return showLogin(fromLogin ? "Code incorrect." : ""); }
      if (fromLogin) showLogin("Impossible de joindre la base de données. Vérifiez votre connexion internet.");
    }
  };

  setInterval(() => { if (!$("#board").hidden) refresh(); }, 4000);
  refresh();
})();
