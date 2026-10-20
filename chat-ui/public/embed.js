/*
 * Website assistant loader. Add to every page of the website:
 *   <script src="https://<chat-host>/embed.js" defer data-position="right" data-lang="fr"></script>
 * Language: data-lang, else the page's <html lang>, else the browser's. With data-default-lang="fr"
 * (WordPress plugin): data-lang (the signed-in user's locale), else the browser's languages, else
 * data-default-lang, else English, keeping only languages the widget supports.
 *
 * Adds a chat button; the chat itself runs in an iframe served by the chat host, so its code and
 * styles can't clash with the site. No dependencies, nothing stored on the site's origin except
 * whether the panel is open (sessionStorage), so it stays open when the visitor follows a link.
 */
(function () {
  "use strict";
  if (window.__siteAssistant) return;
  window.__siteAssistant = true;

  var script = document.currentScript;
  if (!script || !script.src) return;
  var chatOrigin = new URL(script.src).origin;
  var data = script.dataset || {};
  var side = data.position === "left" ? "left" : "right";
  var SUPPORTED = ["fr", "en", "ar"];

  function supported(code) {
    code = String(code || "").slice(0, 2).toLowerCase();
    return SUPPORTED.indexOf(code) >= 0 ? code : null;
  }

  function pickLang() {
    if (data.defaultLang) {
      // WordPress plugin: the visitor's language first (their WordPress account's, data-lang, then their
      // browser's), then the site's default language (data-default-lang), then English.
      var candidates = [data.lang].concat(navigator.languages || [navigator.language], [data.defaultLang]);
      for (var i = 0; i < candidates.length; i++) if (supported(candidates[i])) return supported(candidates[i]);
      return "en";
    }
    return (data.lang || document.documentElement.lang || navigator.language || "en").slice(0, 2).toLowerCase();
  }

  var lang = pickLang();
  var OPEN_KEY = "site-assistant-open";
  var Z = 2147483000;

  function isDark() {
    var root = document.documentElement;
    if (root.classList.contains("dark") || root.dataset.theme === "dark") return true;
    if (root.classList.contains("light") || root.dataset.theme === "light") return false;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }

  function el(tag, styles, attrs) {
    var node = document.createElement(tag);
    Object.assign(node.style, styles);
    for (var k in attrs || {}) node.setAttribute(k, attrs[k]);
    return node;
  }

  var labels = {
    en: ["Open chat assistant", "Close chat assistant", "Chat assistant"],
    fr: ["Ouvrir l'assistant", "Fermer l'assistant", "Assistant du site"],
    ar: ["فتح المساعد", "إغلاق المساعد", "مساعد الموقع"],
  }[lang] || ["Open chat assistant", "Close chat assistant", "Chat assistant"];

  var CHAT_ICON =
    '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';
  var CLOSE_ICON =
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  var button = el(
    "button",
    {
      position: "fixed", bottom: "20px", width: "56px", height: "56px", borderRadius: "50%", border: "none",
      background: data.color || "#c2410c", color: "#fff", cursor: "pointer", zIndex: String(Z + 1),
      display: "flex", alignItems: "center", justifyContent: "center",
      boxShadow: "0 6px 20px rgba(0,0,0,.25)", transition: "transform .15s ease",
    },
    { type: "button", "aria-label": labels[0], "aria-expanded": "false", "aria-haspopup": "dialog" }
  );
  button.style[side] = "20px";
  button.innerHTML = CHAT_ICON;
  button.onmouseenter = function () { button.style.transform = "scale(1.06)"; };
  button.onmouseleave = function () { button.style.transform = ""; };

  var frame = null;
  var container = el("div", {
    position: "fixed", bottom: "88px", width: "390px", height: "min(640px, calc(100vh - 110px))",
    borderRadius: "16px", overflow: "hidden", boxShadow: "0 12px 40px rgba(0,0,0,.28)", zIndex: String(Z),
    display: "none", background: isDark() ? "#0a0a0a" : "#fff",
  }, { role: "dialog", "aria-label": labels[2] });
  container.style[side] = "20px";

  var mobile = window.matchMedia("(max-width: 640px)");
  function layout() {
    if (mobile.matches) {
      Object.assign(container.style, { inset: "0", width: "100%", height: "100%", bottom: "0", borderRadius: "0" });
    } else {
      Object.assign(container.style, {
        inset: "", top: "", bottom: "88px", width: "390px", height: "min(640px, calc(100vh - 110px))", borderRadius: "16px",
      });
      container.style[side === "left" ? "right" : "left"] = "";
      container.style[side] = "20px";
    }
    // On phones the panel covers the screen: hide the button while open (the panel has its own close).
    button.style.display = mobile.matches && isOpen() ? "none" : "flex";
  }
  if (mobile.addEventListener) mobile.addEventListener("change", layout);

  function isOpen() { return container.style.display !== "none"; }

  function post(message) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage(message, chatOrigin);
  }

  function open() {
    if (!frame) {
      var params = new URLSearchParams({ lang: lang, theme: isDark() ? "dark" : "light", page: location.href });
      frame = el("iframe", { width: "100%", height: "100%", border: "0", display: "block" }, {
        src: chatOrigin + "/embed?" + params.toString(),
        title: labels[2],
        referrerpolicy: "strict-origin-when-cross-origin",
      });
      container.appendChild(frame);
    }
    container.style.display = "block";
    button.innerHTML = CLOSE_ICON;
    button.setAttribute("aria-label", labels[1]);
    button.setAttribute("aria-expanded", "true");
    try { sessionStorage.setItem(OPEN_KEY, "1"); } catch { /* storage blocked */ }
    layout();
    post({ type: "site-assistant:focus" });
  }

  function close() {
    container.style.display = "none";
    button.innerHTML = CHAT_ICON;
    button.setAttribute("aria-label", labels[0]);
    button.setAttribute("aria-expanded", "false");
    try { sessionStorage.removeItem(OPEN_KEY); } catch { /* storage blocked */ }
    layout();
    button.focus();
  }

  button.addEventListener("click", function () { if (isOpen()) close(); else open(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && isOpen()) close(); });

  window.addEventListener("message", function (event) {
    if (event.origin !== chatOrigin || !frame || event.source !== frame.contentWindow) return;
    var msg = event.data || {};
    if (msg.type === "site-assistant:ready") post({ type: "site-assistant:page", url: location.href });
    else if (msg.type === "site-assistant:close") close();
    else if (msg.type === "site-assistant:navigate" && typeof msg.url === "string") {
      var target;
      try { target = new URL(msg.url, location.href); } catch { return; }
      // Only follow links to this website: the chat must never send visitors elsewhere.
      if (target.origin !== location.origin) return;
      if (target.pathname === location.pathname && target.search === location.search && target.hash) {
        location.hash = target.hash;
        if (mobile.matches) close(); // let the visitor see the section
      } else {
        location.href = target.href;
      }
    }
  });

  // Keep the assistant aware of the current page in single-page apps (no full reload).
  var lastHref = location.href;
  setInterval(function () {
    if (location.href !== lastHref) {
      lastHref = location.href;
      post({ type: "site-assistant:page", url: lastHref });
    }
  }, 1000);

  // Button color from the admin settings, unless the site set data-color.
  if (!data.color && window.fetch) {
    fetch(chatOrigin + "/api/config")
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (cfg) { if (cfg && /^#[0-9a-f]{6}$/i.test(cfg.color)) button.style.background = cfg.color; })
      .catch(function () {});
  }

  function mount() {
    document.body.appendChild(container);
    document.body.appendChild(button);
    var wasOpen = false;
    try { wasOpen = sessionStorage.getItem(OPEN_KEY) === "1"; } catch { /* storage blocked */ }
    if (wasOpen && !mobile.matches) open();
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
