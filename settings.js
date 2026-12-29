/* Applies saved settings. Load this in the <head> of every page. */
(() => {
  const defaults = { theme: "navy", size: "16", motion: false, compact: false, slides: false, badge: false, links: false };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem("fuse-settings")) || {}; } catch (e) {}
  const prefs = { ...defaults, ...saved };
  const css = document.createElement("style");
  document.head.append(css);

  function apply() {
    document.documentElement.dataset.theme = prefs.theme;
    css.textContent = `html{font-size:${prefs.size}px}body{font-size:1rem}`
      + (prefs.motion ? "*{animation:none!important;transition:none!important;scroll-behavior:auto!important}" : "")
      + (prefs.compact ? "main>section:not(.hero){padding-top:32px;padding-bottom:32px}.what,.grid{gap:8px}" : "")
      + (prefs.slides ? ".hero .slide{animation:none!important}" : "")
      + (prefs.badge ? ".notification-count{display:none!important}" : "")
      + (prefs.links ? "a:not(.btn){text-decoration:underline}" : "");
  }
  const store = () => { try { localStorage.setItem("fuse-settings", JSON.stringify(prefs)); return true; } catch (e) { return false; } };

  window.Fuse = {
    prefs,
    set(key, value) { prefs[key] = value; apply(); return store(); },
    reset() { Object.assign(prefs, defaults); apply(); return store(); }
  };
  apply();
})();