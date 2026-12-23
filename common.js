// Shared by every page: the theme switch, plus loading the scores and working out rankings and regional averages.
const loadHappiness = () => d3.csv("data/happiness.csv", d => ({ country: d.country, score: +d.score, region: d.region })).then(rows => {
  const ranked = [...rows].sort((a, b) => b.score - a.score);
  return {
    rows, ranked,
    happiness: new Map(rows.map(d => [d.country, d.score])),
    regionOf: new Map(rows.map(d => [d.country, d.region])),
    // World Happiness Report regions: mean score and country count for each
    regions: d3.rollup(rows, v => ({ avg: d3.mean(v, d => d.score), n: v.length }), d => d.region),
    rank: new Map(ranked.map((d, i) => [d.country, i + 1])),
    best: ranked[0], worst: ranked[ranked.length - 1],
  };
});

const loadError = (sel, err) => d3.select(sel).html(`<h2>Couldn't load data</h2><p class="muted">${err.message}. If opening the file directly, run a local server (see README).</p>`);

// Light / dark / system theme switch in the rail, remembered on this device.
// The head of each page applies a saved choice before first paint. Storage can be blocked, so it is best-effort.
(() => {
  const THEMES = ["system", "light", "dark"], KEY = "world-happiness-theme", root = document.documentElement;
  const ICONS = {
    system: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
  };
  const LABELS = {
    system: "Theme follows your system. Switch to light",
    light: "Light theme. Switch to dark",
    dark: "Dark theme. Switch to follow your system",
  };
  let theme = root.dataset.theme || "system";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "rail-theme";
  const show = () => {
    btn.innerHTML = ICONS[theme];
    btn.title = LABELS[theme];
    btn.setAttribute("aria-label", LABELS[theme]);
  };
  btn.addEventListener("click", () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    if (theme === "system") delete root.dataset.theme; else root.dataset.theme = theme;
    try { if (theme === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, theme); } catch (e) {}
    show();
  });
  show();
  document.querySelector(".rail-gh").before(btn);
})();
