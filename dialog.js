// Fenêtres pop-up maison (remplacent alert/confirm du navigateur, peu lisibles sur téléphone).
// popup({ title, text, ok, cancel }) -> Promise<boolean>
(() => {
  let dlg;
  const build = () => {
    dlg = document.createElement("dialog");
    dlg.className = "popup";
    dlg.innerHTML = `
      <form method="dialog" class="popup-box">
        <p class="script popup-kicker">Pôle Nord · Message</p>
        <h3 class="popup-title"></h3>
        <p class="popup-text"></p>
        <div class="popup-actions">
          <button class="btn btn-ghost" value="cancel" data-cancel></button>
          <button class="btn" value="ok" data-ok></button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    // Toucher le fond = annuler
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close("cancel"); });
  };

  window.popup = ({ title = "", text = "", ok = "OK", cancel = null } = {}) => new Promise((resolve) => {
    if (!dlg) build();
    if (dlg.open) dlg.close("cancel");
    dlg.querySelector(".popup-title").textContent = title;
    const t = dlg.querySelector(".popup-text");
    t.textContent = text; t.hidden = !text;
    dlg.querySelector("[data-ok]").textContent = ok;
    const c = dlg.querySelector("[data-cancel]");
    c.textContent = cancel || ""; c.hidden = !cancel;
    dlg.returnValue = "";
    dlg.addEventListener("close", () => resolve(dlg.returnValue === "ok"), { once: true });
    if (typeof dlg.showModal === "function") dlg.showModal();
    else resolve(cancel ? window.confirm(title + (text ? "\n" + text : "")) : (window.alert(title + (text ? "\n" + text : "")), true));
    dlg.querySelector("[data-ok]").focus();
  });
})();
