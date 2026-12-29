const W = 960, H = 520;
const svg = d3.select("#map");
const g = svg.append("g");
const tip = d3.select("#tip");

Promise.all([
  d3.json("https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json"),
  loadHappiness(),
]).then(([world, data]) => {
  const { rows, ranked, happiness, regionOf, regions, rank, best, worst } = data;

  // Summary cards
  d3.select("#sAvg").text(d3.mean(rows, d => d.score).toFixed(2));
  d3.select("#sCount").text(`across ${rows.length} countries`);
  d3.select("#sTopScore").text(best.score.toFixed(2));
  d3.select("#sTop").text(best.country);
  d3.select("#sLowScore").text(worst.score.toFixed(2));
  d3.select("#sLow").text(worst.country);
  d3.select("#sGap").text((best.score - worst.score).toFixed(2));

  const countries = topojson.feature(world, world.objects.countries);
  // Mercator blows up near the poles, so drop Antarctica.
  countries.features = countries.features.filter(d => d.properties.name !== "Antarctica");
  // A few map shapes use older or shortened names; give them the names the scores use.
  const SHAPE_NAMES = { "United States of America": "United States", "Bosnia and Herz.": "Bosnia and Herzegovina",
    "Dominican Rep.": "Dominican Republic", "Macedonia": "North Macedonia", "Turkey": "Türkiye",
    "eSwatini": "Eswatini", "Dem. Rep. Congo": "DR Congo" };
  countries.features.forEach(f => { f.properties.name = SHAPE_NAMES[f.properties.name] || f.properties.name; });

  const projection = d3.geoMercator().fitExtent([[5, 5], [W - 5, H - 5]], countries);
  const path = d3.geoPath(projection);

  const [lo, hi] = d3.extent(rows, d => d.score);
  // Offset so the lightest country is still visibly blue, not white.
  const blues = t => d3.interpolateBlues(0.15 + 0.85 * t);
  // The scale stays fixed on the latest year so colours compare across years; clamp covers the few scores outside it.
  const color = d3.scaleSequential(blues).domain([lo, hi]).clamp(true);
  // The scores the map is showing: the latest year, or an earlier one picked with the year slider.
  let shown = happiness;
  const fill = name => shown.has(name) ? color(shown.get(name)) : "var(--nodata)";

  let selected = null;

  // Shareable links: ?c= (the selected country) and ?year= (an earlier year; the latest stays out of the link).
  const query = new URLSearchParams(location.search);
  let linkYear = query.get("year"); // held until the history file has loaded
  let shownYear = null; // null means the latest year
  function shareUrl() {
    const q = new URLSearchParams();
    if (selected) q.set("c", selected);
    if (shownYear || linkYear) q.set("year", shownYear || linkYear);
    const qs = q.toString();
    return location.pathname + (qs ? "?" + qs : "");
  }
  let urlTimer = 0;
  function saveUrlSoon() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => history.replaceState(null, "", shareUrl()), 300);
  }
  d3.select("#mapShare").on("click", () => {
    const btn = d3.select("#mapShare");
    const done = msg => { btn.text(msg); setTimeout(() => btn.text("Copy link"), 1600); };
    clearTimeout(urlTimer);
    history.replaceState(null, "", shareUrl());
    if (navigator.clipboard) navigator.clipboard.writeText(location.origin + shareUrl()).then(() => done("Copied"), () => done("Use address bar"));
    else done("Use address bar");
  });

  const paths = g.selectAll("path")
    .data(countries.features)
    .join("path")
      .attr("class", "country")
      .attr("d", path)
      .attr("fill", d => fill(d.properties.name))
      .on("mousemove", (e, d) => {
        const v = shown.get(d.properties.name);
        tip.style("opacity", 1)
           .style("left", e.clientX + 12 + "px").style("top", e.clientY + 12 + "px")
           .text(`${d.properties.name}: ${v != null ? v.toFixed(2) : "no data"}`);
      })
      .on("mouseleave", () => tip.style("opacity", 0))
      .on("click", (e, d) => { e.stopPropagation(); select(d.properties.name, true); });

  // Zoom / pan
  const zoom = d3.zoom().scaleExtent([1, 10])
    .translateExtent([[0, 0], [W, H]])
    .on("zoom", e => g.attr("transform", e.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  svg.on("click", () => select(null));

  d3.select("#zoom-in").on("click", () => svg.transition().call(zoom.scaleBy, 1.6));
  d3.select("#zoom-out").on("click", () => svg.transition().call(zoom.scaleBy, 1 / 1.6));
  d3.select("#reset").on("click", () => { select(null); resetView(); });
  const resetView = () => svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity);

  function zoomTo(feature) {
    const [[x0, y0], [x1, y1]] = path.bounds(feature);
    const k = Math.max(1, Math.min(8, 0.8 / Math.max((x1 - x0) / W, (y1 - y0) / H)));
    const t = d3.zoomIdentity.translate(W / 2, H / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    svg.transition().duration(700).call(zoom.transform, t);
  }

  // Selection + detail card
  function select(name, doZoom) {
    selected = name;
    paths.classed("selected", d => d.properties.name === name);
    // Keep the selection in the URL so the address bar is always a shareable link.
    history.replaceState(null, "", shareUrl());
    const detail = d3.select("#detail");
    if (!name) {
      detail.html("<h2>Select a country</h2><p class='muted'>Click the map or search for a country.</p>");
      return;
    }
    const v = happiness.get(name);
    if (v == null) {
      detail.html(`<h2></h2><p class="muted">No data for this country.</p>`).select("h2").text(name);
    } else {
      const reg = regions.get(regionOf.get(name)), diff = v - reg.avg;
      detail.html(`<h2></h2>
        <div class="big">${v.toFixed(2)}</div>
        <div class="bar"><i style="width:${(v / 10) * 100}%"></i></div>
        <p class="muted">Rank ${rank.get(name)} of ${rows.length}</p>
        <div class="region"><span class="k"></span><b>${reg.avg.toFixed(2)}</b>
          <span class="badge ${diff >= 0 ? "green" : ""}">${diff >= 0 ? "+" : "−"}${Math.abs(diff).toFixed(2)} vs region</span>
          <div class="bar"><i style="width:${(reg.avg / 10) * 100}%"></i></div>
          <p class="muted">Average of ${reg.n} countries</p></div>
        <a class="btn soft" href="country.html?c=${encodeURIComponent(name)}">Open country page</a>
        <a class="btn soft" href="compare.html?a=${encodeURIComponent(name)}">Compare with another country</a>`).select("h2").text(name);
      detail.select(".region .k").text(regionOf.get(name));
    }
    // A few scored countries (Bahrain, Malta) have no shape on the 1:110m map.
    const shape = countries.features.find(f => f.properties.name === name);
    if (doZoom && shape) zoomTo(shape);
  }

  // Keyboard navigation: with the map focused, arrow keys jump to the nearest scored
  // country in that direction, Enter opens its country page and Escape clears.
  const centre = new Map(countries.features.filter(f => happiness.has(f.properties.name))
    .map(f => [f.properties.name, path.centroid(f)]));
  const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function neighbour(from, [dx, dy]) {
    const dimmed = new Set(paths.filter(".dim").data().map(d => d.properties.name));
    let pick = null, bestCost = Infinity;
    for (const [name, [x, y]] of centre) {
      if (name === selected || dimmed.has(name)) continue;
      const along = (x - from[0]) * dx + (y - from[1]) * dy;
      const across = Math.abs((x - from[0]) * dy) + Math.abs((y - from[1]) * dx);
      // Must lie in the pressed direction; drifting sideways costs double.
      if (along <= 0 || across > along * 2) continue;
      const cost = along + 2 * across;
      if (cost < bestCost) { bestCost = cost; pick = name; }
    }
    return pick;
  }
  svg.on("keydown", e => {
    if (e.key === "Enter" && happiness.has(selected)) {
      location.href = "country.html?c=" + encodeURIComponent(selected);
    } else if (e.key === "Escape") {
      select(null);
    } else if (DIRS[e.key]) {
      e.preventDefault(); // stop the page scrolling
      // With nothing selected, start from the middle of the map.
      const next = neighbour(centre.get(selected) || [W / 2, H / 2], DIRS[e.key]);
      if (!next) return;
      select(next);
      // Keep the current zoom level, but pan so the country stays in view.
      svg.transition().duration(300).call(zoom.translateTo, ...centre.get(next));
    }
  });

  // Search
  d3.select("#countries").selectAll("option").data(ranked.map(d => d.country).sort()).join("option").attr("value", d => d);
  d3.select("#search").on("change", function () {
    const match = [...happiness.keys()].find(k => k.toLowerCase() === this.value.trim().toLowerCase());
    if (match) { select(match, true); this.blur(); }
  });

  // Legend
  const lw = 220, lh = 10, lx = 20, ly = H - 36;
  const grad = svg.append("defs").append("linearGradient").attr("id", "lg");
  d3.range(0, 1.01, 0.1).forEach(t =>
    grad.append("stop").attr("offset", t * 100 + "%").attr("stop-color", color(lo + t * (hi - lo))));
  const leg = svg.append("g").attr("class", "legend").attr("transform", `translate(${lx},${ly})`);
  leg.append("rect").attr("width", lw).attr("height", lh).attr("fill", "url(#lg)");
  leg.append("text").attr("y", lh + 12).text(lo.toFixed(1));
  leg.append("text").attr("x", lw).attr("y", lh + 12).attr("text-anchor", "end").text(hi.toFixed(1));
  leg.append("text").attr("y", -5).text("Happiness score");

  // Colour-blind palette toggle, remembered between visits. Cividis reads the same
  // with red-green or blue-yellow colour blindness.
  function setPalette(cvd) {
    color.interpolator(cvd ? d3.interpolateCividis : blues);
    paths.attr("fill", d => fill(d.properties.name));
    grad.selectAll("stop").attr("stop-color", (t, i) => color(lo + i / 10 * (hi - lo)));
    document.body.classList.toggle("cvd", cvd);
    d3.select("#palette").attr("aria-pressed", cvd);
    try { localStorage.setItem("palette", cvd ? "cvd" : "blues"); } catch (e) {}
  }
  let saved = null;
  try { saved = localStorage.getItem("palette"); } catch (e) {}
  if (saved === "cvd") setPalette(true);
  d3.select("#palette").on("click", function () { setPalette(this.getAttribute("aria-pressed") !== "true"); });

  // Map filters: highlight one region and/or a score range; everything else fades back.
  const bands = d3.range(Math.floor(lo), Math.ceil(hi)).reverse().map(b => [b, b + 1]);
  d3.select("#fRegion").selectAll("option").data(["", ...[...regions.keys()].sort()]).join("option")
    .attr("value", d => d).text(d => d || "All regions");
  d3.select("#fBand").selectAll("option").data(["", ...bands.map(b => b.join("-"))]).join("option")
    .attr("value", d => d).text(d => d ? d.replace("-", " to ") : "All scores");
  function applyFilters() {
    const region = d3.select("#fRegion").property("value"), band = d3.select("#fBand").property("value");
    const [bLo, bHi] = band ? band.split("-").map(Number) : [-Infinity, Infinity];
    // Upper bound is exclusive except for the top band, so every score lands in exactly one band.
    const top = bHi === bands[0][1];
    // Scores below the lowest band (possible in earlier years) count towards it, and likewise at the top.
    const low = bLo === bands[bands.length - 1][0];
    const match = name => shown.has(name) && (!region || regionOf.get(name) === region) &&
      (shown.get(name) >= bLo || low) && (shown.get(name) < bHi || top);
    const active = !!(region || band);
    paths.classed("dim", d => active && !match(d.properties.name));
    const n = [...shown.keys()].filter(match).length;
    d3.select("#fCount").text(active ? `${n} of ${shown.size} countries highlighted` : "");
    d3.select("#fClear").property("hidden", !active);
    drawMapTable(match, active);
  }

  // Table fallback for the map: the same scores as the colours, for screen readers and anyone who can't tell shades apart.
  function drawMapTable(match, active) {
    const year = d3.select("#yearLabel").text();
    const list = [...shown].filter(([name]) => !active || match(name)).sort((a, b) => b[1] - a[1]);
    d3.select("#mapTableCap").text(`${list.length} countries${active ? " highlighted" : ""}${/^\d{4}$/.test(year) ? `, ${year} scores` : ""}, highest first`);
    d3.select("#mapTable").selectAll("tr").data(list, d => d[0]).join(enter => {
      const row = enter.append("tr");
      // Only countries in the latest year have a country page.
      row.append("td").each(function (d) {
        const cell = d3.select(this);
        if (happiness.has(d[0])) cell.append("a").attr("href", `country.html?c=${encodeURIComponent(d[0])}`).text(d[0]);
        else cell.text(d[0]);
      });
      row.append("td").attr("class", "col-region muted").text(d => regionOf.get(d[0]) || "–");
      row.append("td").attr("class", "num").append("span").attr("class", "score");
      return row;
    }).order().select(".score").text(d => d[1].toFixed(2));
  }
  d3.selectAll("#fRegion, #fBand").on("change", applyFilters);
  d3.select("#fClear").on("click", () => { d3.selectAll("#fRegion, #fBand").property("value", ""); applyFilters(); });
  applyFilters(); // fills the table straight away, before the score history arrives

  // Year slider: recolour the map with an earlier year's scores. The cards and the detail panel stay on the latest year.
  d3.csv("data/happiness_history.csv", d => ({ country: d.country, year: +d.year, score: +d.score })).then(history => {
    const byYear = d3.rollup(history, v => new Map(v.map(d => [d.country, d.score])), d => d.year);
    // The report skipped 2013, so the slider steps through the years that exist rather than a number range.
    const years = [...byYear.keys()].sort(d3.ascending), latest = years[years.length - 1];
    const slider = d3.select("#year").attr("max", years.length - 1).property("value", years.length - 1).property("disabled", false);
    function setYear(i) {
      const y = years[i];
      shown = y === latest ? happiness : byYear.get(y);
      shownYear = y === latest ? null : y;
      paths.attr("fill", d => fill(d.properties.name));
      d3.select("#yearLabel").text(y);
      slider.attr("aria-valuetext", y);
      d3.select("#yearNote").text(y === latest ? "" : `Map shows ${y} scores for ${shown.size} countries. The cards and details stay on ${latest}.`);
      applyFilters();
    }
    // Play steps through the years about once a second and stops on the latest; dragging the slider stops it.
    const play = d3.select("#yearPlay").property("disabled", false);
    let timer = null;
    function stop() {
      clearInterval(timer); timer = null;
      play.text("Play").attr("aria-pressed", "false");
    }
    function step() {
      const i = +slider.property("value") + 1;
      slider.property("value", i);
      setYear(i);
      saveUrlSoon();
      if (i >= years.length - 1) stop();
    }
    play.on("click", () => {
      if (timer) return stop();
      // From the latest year, start again at the first.
      if (+slider.property("value") >= years.length - 1) { slider.property("value", 0); setYear(0); saveUrlSoon(); }
      play.text("Pause").attr("aria-pressed", "true");
      timer = setInterval(step, 1000);
    });
    slider.on("input", function () { stop(); setYear(+this.value); saveUrlSoon(); });
    // A linked year opens on that year; one the report doesn't have opens on the latest.
    const start = years.includes(+linkYear) ? years.indexOf(+linkYear) : years.length - 1;
    linkYear = null;
    slider.property("value", start);
    setYear(start);
  }).catch(err => { linkYear = null; d3.select("#yearNote").text(`Couldn't load the score history: ${err.message}.`); });

  // Arriving from a ranking or a shared link: index.html?c=Finland opens that country.
  const linked = query.get("c");
  if (happiness.has(linked)) select(linked, true);
}).catch(err => loadError("#detail", err));
