(() => {
  const SUSPECTS = [
    { id: "gribouille", name: "Gribouille", job: "Lutin responsable des emballages.", trait: "Râleur professionnel, syndicaliste à ses heures perdues.", special: "Porte toujours un bonnet vert.", motive: "Estime que les lutins ne sont pas assez payés en biscuits." },
    { id: "rudolph", name: "Rudolph", job: "Responsable de la navigation du traîneau.", trait: "Narcissique, parle constamment de son nez.", special: "Ne supporte pas qu'on parle d'un autre renne que lui.", motive: "Veut être payé en carottes premium." },
    { id: "madame-noel", name: "Madame Noël", job: "Responsable de la logistique et des biscuits.", trait: "Autoritaire, ne supporte plus les miettes partout.", special: "Connaît tous les secrets de l'atelier.", motive: "Veut enfin prendre des vacances." },
    { id: "yeti", name: "Yéti", job: "Responsable du refroidissement des boissons.", trait: "Mange tout ce qui est congelé.", special: "Peut disparaître plusieurs heures pour faire une sieste.", motive: "Veut supprimer Noël pour pouvoir hiberner." },
    { id: "casse-noisette", name: "Casse-noisette", job: "Responsable de la sécurité.", trait: "Très sérieux, même quand il ne se passe rien.", special: "Ne quitte jamais son poste de surveillance.", motive: "Veut devenir chef de la sécurité mondiale." },
  ];
  const nameOf = (id) => (SUSPECTS.find((s) => s.id === id) || {}).name || "";
  const CLUES = { A: "Indice A – La poussière dorée", B: "Indice B – Le ruban vert", C: "Indice C – Le registre des clés" };

  const STEPS = ["e1", "e2", "e3", "e4", "e5", "verdict"];
  const DURATION = 75 * 60;
  const KEY = "noel-enquete-v3";
  const POLL_MS = 6000;

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- État local (copie de secours sur le téléphone) ----------
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const saveLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
  let state = load();
  state.answers = state.answers || {};
  let revealed = false;

  // ---------- Base de données (Supabase, voir rpc.js) ----------
  const creds = () => ({ p_id: state.playerId, p_secret: state.secret });

  const offlineEl = $("#offline");
  const setOnline = (ok) => { offlineEl.hidden = ok; };

  let syncTimer = null;
  let dirty = false;
  const syncLater = (delay) => { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync().catch(() => {}), delay); };
  const queueSync = (delay = 700) => { dirty = true; syncLater(delay); };
  const sync = async (extra = {}) => {
    if (!state.playerId) return;
    clearTimeout(syncTimer);
    try {
      const r = await rpc("save_player", {
        ...creds(), p_answers: state.answers, p_screen: state.screen, p_started_at: state.startedAt || null, ...extra,
      });
      dirty = false;
      setOnline(true);
      return r;
    } catch (e) {
      if (e.code === "verrouille") { revealed = true; onRevealed(); return; }
      if (e.code === "inconnu") { forgetPlayer(); return; }
      setOnline(false);
      syncLater(5000);
      throw e;
    }
  };

  const forgetPlayer = () => {
    state = { answers: {} }; saveLocal();
    resetFields();
    show("cover");
  };

  // ---------- Rendu des suspects ----------
  $("#suspect-list").innerHTML = SUSPECTS.map((s) => `
    <div class="suspect">
      <img src="assets/suspects/${s.id}.png" alt="Portrait de ${s.name}" width="110" height="115">
      <div>
        <h3>${s.name}</h3>
        <p><b>Profession :</b> ${s.job}</p>
        <p><b>Caractère :</b> ${s.trait}</p>
        <p><b>Particularité :</b> ${s.special}</p>
        <p><b>Mobile possible :</b> ${s.motive}</p>
      </div>
    </div>`).join("");

  $$("[data-suspect-select]").forEach((sel) => SUSPECTS.forEach((s) => sel.add(new Option(s.name, s.id))));

  $$(".steps").forEach((nav) => {
    nav.innerHTML = STEPS.map((id, i) =>
      `<button type="button" data-go="${id}" class="${id === "verdict" ? "final" : ""}" aria-label="${id === "verdict" ? "Rapport final" : "Épreuve " + (i + 1)}">${id === "verdict" ? "Rapport" : i + 1}</button>`
    ).join("");
  });

  const showName = () => $$("[data-player-name]").forEach((el) => (el.textContent = state.name || ""));

  // ---------- Champs ----------
  const fields = $$("main [name]");
  const readField = (name) => {
    const els = fields.filter((f) => f.name === name);
    if (els[0].type === "checkbox") return els.filter((e) => e.checked).map((e) => e.value);
    if (els[0].type === "radio") return (els.find((e) => e.checked) || {}).value || "";
    return els[0].value;
  };
  const restore = () => {
    fields.forEach((f) => {
      const v = state.answers[f.name];
      if (f.type === "checkbox") f.checked = Array.isArray(v) && v.includes(f.value);
      else if (f.type === "radio") f.checked = v === f.value;
      else f.value = v ?? "";
    });
  };
  const resetFields = () => fields.forEach((f) => { if (f.type === "checkbox" || f.type === "radio") f.checked = false; else f.value = ""; });
  const onField = (f) => () => { state.answers[f.name] = readField(f.name); saveLocal(); queueSync(); };
  fields.forEach((f) => { f.addEventListener("input", onField(f)); f.addEventListener("change", onField(f)); });
  restore(); showName();

  // ---------- Navigation ----------
  const GAME_SCREENS = new Set(["briefing", "suspects", ...STEPS]);
  let reviewing = false;
  const show = (id) => {
    // Sans nom, impossible d'aller plus loin que l'écran du nom
    if (!state.playerId && id !== "cover" && id !== "name") id = "name";
    // Rapport envoyé ou coupable révélé : les épreuves ne s'ouvrent qu'en relecture
    const locked = revealed || !!state.submittedAt;
    if (!locked || !GAME_SCREENS.has(id)) reviewing = false;
    if (locked && GAME_SCREENS.has(id) && !reviewing) id = revealed ? "results" : "waiting";
    $$(".screen").forEach((s) => (s.hidden = s.dataset.screen !== id));
    $("#topbar").hidden = reviewing || !state.startedAt || !GAME_SCREENS.has(id);
    $("#review-bar").hidden = !reviewing;
    $("#review-exit").textContent = revealed ? "Mes résultats" : "Mon rapport";
    document.body.classList.toggle("reviewing", reviewing);
    fields.forEach((f) => (f.disabled = reviewing));
    $("#submit").hidden = reviewing;
    $("[data-start-timer]").textContent = reviewing ? "Relire les épreuves"
      : state.startedAt ? "Reprendre l'enquête" : "Lancer le chrono et commencer";
    const idx = STEPS.indexOf(id);
    $$(".steps button").forEach((b) => {
      const i = STEPS.indexOf(b.dataset.go);
      b.classList.toggle("current", i === idx);
      b.classList.toggle("done", i < idx);
    });
    // En relecture, rien n'est enregistré ni envoyé
    if (reviewing) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (id === "waiting") renderSummary();
    if (id === "name") setTimeout(() => $("#player-name").focus(), 50);
    const changed = state.screen !== id;
    state.screen = id; saveLocal();
    if (changed && state.playerId && id !== "results") queueSync(100);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (!b) return;
    if (b.hasAttribute("data-start-timer") && !state.startedAt && !reviewing) { state.startedAt = Date.now(); saveLocal(); }
    show(b.dataset.go);
  });

  // Relecture des énigmes après l'envoi du rapport ou la révélation
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-review]")) return;
    reviewing = true;
    show("briefing");
  });
  $("#review-exit").addEventListener("click", () => { reviewing = false; show(revealed ? "results" : "waiting"); });

  // Touche Entrée / « Suivant » du clavier mobile : passe à l'étape suivante
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT" || e.target.type !== "text" || e.target.form) return;
    e.preventDefault();
    e.target.blur();
    const next = e.target.closest(".screen")?.querySelector(".actions .btn:last-child");
    if (next) next.click();
  });

  // ---------- Inscription du joueur ----------
  $("#name-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $("#player-name");
    const err = $("#name-error");
    const name = input.value.trim();
    if (!name) { err.textContent = "Indiquez votre nom pour commencer l'enquête."; err.hidden = false; input.focus(); return; }
    err.hidden = true;
    const btn = $("#name-submit");
    btn.disabled = true;
    try {
      const r = await rpc("register_player", { p_name: name });
      state = { playerId: r.id, secret: r.secret, name: r.name, answers: {} };
      saveLocal(); resetFields(); showName(); setOnline(true);
      show("briefing");
    } catch {
      err.textContent = "Impossible de joindre le Père Noël. Vérifiez votre connexion internet, puis réessayez.";
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- Chrono ----------
  const timerEl = $("#timer");
  const tick = () => {
    if (!state.startedAt) return;
    const end = state.submittedAt || Date.now();
    const left = DURATION - Math.floor((end - state.startedAt) / 1000);
    const abs = Math.abs(left);
    const txt = `${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
    timerEl.textContent = left < 0 ? `+${txt}` : txt;
    timerEl.classList.toggle("low", left < 5 * 60);
    timerEl.title = left < 0 ? "Temps dépassé" : "Temps restant";
  };
  setInterval(tick, 1000); tick();

  // ---------- Envoi du rapport ----------
  $("#submit").addEventListener("click", async () => {
    if (!state.answers.culprit) {
      await popup({ title: "Il manque le coupable !", text: "Désignez un suspect avant d'envoyer votre rapport.", ok: "Compris" });
      return;
    }
    const go = await popup({
      title: "Envoyer votre rapport au Père Noël ?",
      text: "Vous pourrez encore le modifier tant que le coupable n'est pas révélé.",
      ok: "Envoyer", cancel: "Pas encore",
    });
    if (!go) return;
    const btn = $("#submit");
    btn.disabled = true;
    try {
      const r = await sync({ p_submit: true });
      if (!r) return;
      state.submittedAt = r.submittedAt || Date.now();
      saveLocal();
      show("waiting");
    } catch {
      await popup({ title: "Rapport non envoyé", text: "Vérifiez votre connexion internet et réessayez.", ok: "D'accord" });
    } finally {
      btn.disabled = false;
    }
  });

  $("#edit").addEventListener("click", async () => {
    delete state.submittedAt; saveLocal();
    try { await sync({ p_unsubmit: true }); } catch {}
    show("verdict");
  });

  const renderSummary = () => {
    const a = state.answers;
    const rows = [
      ["Message décrypté", a.e1], ["Lieu mystérieux", a.e2],
      ["Déclarations suspectes", (a.e3 || []).map(nameOf).join(", ")],
      ["Menteur", nameOf(a.e4liar)], ["Indice décisif", CLUES[a.e4clue]], ["Motivation", a.e4motive],
      ["Cachette", a.e5], ["Coupable", nameOf(a.culprit)], ["Mobile", a.motive],
    ];
    $("#summary").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v ? esc(v) : "<em>—</em>"}</dd>`).join("");
  };

  // ---------- Révélation ----------
  const BADGE = { ok: "Bonne réponse", part: "Presque", ko: "Raté" };
  let resultsShown = false;

  const onRevealed = async () => {
    if (!state.playerId || resultsShown) return;
    try {
      const me = await rpc("get_me", creds());
      if (!me.result) return;
      renderResults(me);
      resultsShown = true;
      show("results");
    } catch (e) {
      if (e.code === "inconnu") forgetPlayer();
    }
  };

  const renderResults = (me) => {
    const { result, key } = me;
    const name = state.name || me.name || "";
    const titles = {
      sauve: ["Noël est sauvé", `Bravo ${name} ! Le voleur est démasqué et le cadeau retrouvé. Le Père Noël a enfin quitté son fauteuil.`],
      coupable: ["Coupable démasqué", "Vous avez trouvé le voleur, mais le cadeau reste introuvable… Relisez bien le dernier message !"],
      rate: ["Noël en péril", "Le vrai coupable vous a filé entre les doigts. Préparez les chaussettes grises et les boîtes de conserve…"],
    };
    const [title, text] = titles[result.verdict];
    $("#result-kicker").textContent = `Rapport de ${name}`;
    $("#result-title").textContent = title;
    $("#result-score").textContent = `${String(result.score).replace(".", ",")} / ${result.total} bonnes réponses`;
    $("#result-text").textContent = me.submittedAt ? text : "Votre rapport n'a pas été envoyé à temps… mais voici la solution.";
    $("#corrections").innerHTML = result.items.map((it) => `
      <li class="corr ${it.status}">
        <div class="corr-head"><span class="corr-title">${esc(it.title)}</span><span class="badge">${BADGE[it.status]}</span></div>
        <p class="yours">Votre réponse : ${it.yours ? esc(it.yours) : "<em>aucune</em>"}</p>
        <p>${esc(it.expl)}</p>
      </li>`).join("");
    $("#answer-key").innerHTML = `
      <p class="script kicker">Le corrigé</p>
      <p><strong>Coupable :</strong> ${esc(key.culprit)}</p>
      <p><strong>Indice décisif :</strong> ${esc(key.clue)}</p>
      <p><strong>Mobile :</strong> ${esc(key.motive)}</p>
      <p><strong>Cachette :</strong> ${esc(key.hideout)}</p>`;
  };

  const poll = async () => {
    try {
      const r = await rpc("get_state");
      setOnline(true);
      if (dirty) queueSync(0);
      if (r.revealed && !revealed) { revealed = true; onRevealed(); }
      if (!r.revealed && revealed) { revealed = false; resultsShown = false; show(state.submittedAt ? "waiting" : (state.screen === "results" ? "verdict" : state.screen)); }
    } catch {
      setOnline(false);
    }
  };
  setInterval(poll, POLL_MS);

  // ---------- Démarrage ----------
  (async () => {
    if (state.playerId) {
      try {
        const me = await rpc("get_me", creds());
        setOnline(true);
        // Si ce téléphone a perdu ses réponses, on reprend celles du serveur
        if (!Object.keys(state.answers).length && me.answers) { state.answers = me.answers; restore(); }
        state.name = me.name; showName();
        if (me.submittedAt) state.submittedAt = me.submittedAt;
        saveLocal();
        if (me.revealed) { revealed = true; renderResults(me); resultsShown = true; show("results"); return; }
      } catch (e) {
        if (e.code === "inconnu") { forgetPlayer(); return; }
        setOnline(false);
      }
    }
    const s = state.screen === "results" ? "verdict" : state.screen;
    show(state.submittedAt ? "waiting" : s || "cover");
  })();
})();
