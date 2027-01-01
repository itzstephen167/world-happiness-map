loadHappiness().then(({ rows, ranked, rank, regions }) => {
  function fillList(sel, data) {
    d3.select(sel).selectAll("li").data(data).join("li").append("a")
      .attr("href", d => `index.html?c=${encodeURIComponent(d.country)}`)
      .html(d => `<span class="rank">${rank.get(d.country)}</span><span>${d.country}</span><span class="score">${d.score.toFixed(2)}</span>`);
  }
  fillList("#top", ranked.slice(0, 10));
  fillList("#bottom", ranked.slice(-10).reverse());

  // Score distribution: how many countries fall in each half-point band, with one country marked
  const DW = 720, DH = 230, M = { t: 16, r: 12, b: 34, l: 34 };
  const x = d3.scaleLinear().domain([Math.floor(d3.min(rows, d => d.score)), Math.ceil(d3.max(rows, d => d.score))]).range([M.l, DW - M.r]);
  const bins = d3.bin().domain(x.domain()).thresholds(d3.range(x.domain()[0], x.domain()[1], 0.5))(rows.map(d => d.score));
  const y = d3.scaleLinear().domain([0, d3.max(bins, b => b.length)]).nice().range([DH - M.b, M.t]);
  const dist = d3.select("#dist");
  dist.append("g").attr("class", "dist-axis").attr("transform", `translate(0,${DH - M.b})`)
    .call(d3.axisBottom(x).ticks(x.domain()[1] - x.domain()[0]).tickSizeOuter(0));
  dist.append("g").attr("class", "dist-axis").attr("transform", `translate(${M.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickSize(-(DW - M.l - M.r))).call(g => g.select(".domain").remove());
  dist.append("text").attr("class", "dist-label").attr("x", DW - M.r).attr("y", DH - 4).attr("text-anchor", "end").text("Happiness score");
  const bars = dist.append("g").selectAll("rect").data(bins).join("rect")
    .attr("class", "dist-bar").attr("x", b => x(b.x0) + 1).attr("width", b => Math.max(0, x(b.x1) - x(b.x0) - 2))
    .attr("y", b => y(b.length)).attr("height", b => y(0) - y(b.length)).attr("rx", 3);
  bars.append("title").text(b => `${b.x0.toFixed(1)}–${b.x1.toFixed(1)}: ${b.length} ${b.length === 1 ? "country" : "countries"}`);
  // Table fallback: the same counts as the bars
  const distRows = d3.select("#distTable").selectAll("tr").data(bins).join("tr");
  distRows.append("td").text(b => `${b.x0.toFixed(1)}–${b.x1.toFixed(1)}`);
  distRows.append("td").attr("class", "num").append("span").attr("class", "score").text(b => b.length);
  const mark = dist.append("g").attr("class", "dist-mark").style("display", "none");
  mark.append("line").attr("y1", M.t - 6).attr("y2", DH - M.b);
  const markText = mark.append("text").attr("y", M.t - 6);

  const distPick = d3.select("#distPick");
  distPick.selectAll("option").data(["", ...ranked.map(d => d.country).sort()]).join("option")
    .attr("value", d => d).text(d => d || "Mark a country…");
  function drawMark() {
    const name = distPick.property("value"), d = rows.find(r => r.country === name);
    const bin = d && bins.find(b => d.score >= b.x0 && (d.score < b.x1 || b === bins[bins.length - 1]));
    bars.classed("on", b => b === bin);
    mark.style("display", d ? null : "none");
    const peak = bins[d3.maxIndex(bins, b => b.length)];
    const total = `${rows.length} countries in half-point bands. The most common band is ${peak.x0.toFixed(1)}–${peak.x1.toFixed(1)}, with ${peak.length} countries.`;
    if (!d) { d3.select("#distDesc").text(total); return; }
    const px = x(d.score), right = px > DW - 140;
    mark.attr("transform", `translate(${px},0)`);
    markText.attr("x", right ? -6 : 6).attr("text-anchor", right ? "end" : "start").text(`${d.country} ${d.score.toFixed(2)}`);
    d3.select("#distDesc").text(`${total} ${d.country} scores ${d.score.toFixed(2)}, ranked ${rank.get(d.country)} of ${rows.length}, in the ${bin.x0.toFixed(1)}–${bin.x1.toFixed(1)} band${bin.length === 1 ? ", on its own" : ` with ${bin.length - 1} other ${bin.length === 2 ? "country" : "countries"}`}.`);
  }
  distPick.on("change", drawMark);
  drawMark();

  // The 2011–2024 history, shared by the movers lists and the full table's year picker
  const historyP = d3.csv("data/happiness_history.csv", d => ({ country: d.country, year: +d.year, score: +d.score }));

  // Biggest movers: change in score between an earlier year and the latest one, for countries scored in both
  historyP.then(history => {
    const byYear = d3.rollup(history, v => new Map(v.map(d => [d.country, d.score])), d => d.year);
    const years = [...byYear.keys()].sort(d3.ascending);
    const latest = years[years.length - 1], now = byYear.get(latest);
    const signed = v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;

    const fromSel = d3.select("#moversFrom");
    fromSel.selectAll("option").data(years.slice(0, -1)).join("option").attr("value", d => d).text(d => d);

    function fillMovers(sel, data) {
      d3.select(sel).selectAll("li").data(data, d => d.country).join("li").html("").append("a")
        .attr("href", d => `index.html?c=${encodeURIComponent(d.country)}`)
        .html((d, i) => `<span class="rank">${i + 1}</span><span>${d.country}<small class="muted">${d.from.toFixed(2)} → ${d.to.toFixed(2)}</small></span><span class="score">${signed(d.change)}</span>`);
      d3.select(sel).selectAll("li").order();
    }
    function drawMovers() {
      const year = +fromSel.property("value"), then = byYear.get(year);
      const moved = [...now].filter(([c]) => then.has(c) && rank.has(c))
        .map(([country, to]) => ({ country, from: then.get(country), to, change: to - then.get(country) }))
        .sort((a, b) => b.change - a.change);
      fillMovers("#risers", moved.filter(d => d.change > 0).slice(0, 10));
      fillMovers("#fallers", moved.filter(d => d.change < 0).reverse().slice(0, 10));
      d3.select("#moversNote").text(`Change in score from ${year} to ${latest}, for the ${moved.length} countries scored in both years. Each year's score is the report's three-year average ending in that year.`);
    }
    fromSel.on("change", drawMovers);
    drawMovers();
  }).catch(err => d3.select("#moversNote").text(`Couldn't load the score history: ${err.message}.`));

  // Biggest single-year jumps and drops: every pair of back-to-back years for every country, so one country
  // can appear more than once. With no 2013 data, 2012 to 2014 is a two-year step and is left out.
  historyP.then(history => {
    const steps = d3.groups(history, d => d.country).flatMap(([country, v]) =>
      d3.pairs(d3.sort(v, d => d.year), (a, b) => ({ country, from: a, to: b, change: b.score - a.score })))
      .filter(d => d.to.year - d.from.year === 1)
      .sort((a, b) => b.change - a.change);
    function fillJumps(sel, data) {
      const li = d3.select(sel).selectAll("li").data(data).join("li").html("");
      li.each(function (d, i) {
        // Countries missing from the latest data have no page of their own, so they are listed without a link
        const row = d3.select(this).append(rank.has(d.country) ? "a" : "div").attr("class", "rank-row");
        if (rank.has(d.country)) row.attr("href", `country.html?c=${encodeURIComponent(d.country)}`);
        row.html(`<span class="rank">${i + 1}</span><span>${d.country}<small class="muted">${d.from.year}–${d.to.year} · ${d.from.score.toFixed(2)} → ${d.to.score.toFixed(2)}</small></span><span class="score">${d.change >= 0 ? "+" : "−"}${Math.abs(d.change).toFixed(2)}</span>`);
      });
    }
    fillJumps("#jumpsUp", steps.slice(0, 10));
    fillJumps("#jumpsDown", steps.slice(-10).reverse());
    const years = new Set(history.map(d => d.year)), [first, last] = d3.extent(years);
    const gaps = d3.range(first, last + 1).filter(y => !years.has(y));
    d3.select("#jumpsNote").text(`The largest changes from one year to the next between ${first} and ${last}, out of ${steps.length.toLocaleString("en-GB")} back-to-back pairs of years.${gaps.length ? ` There is no ${gaps.join(" or ")} data, so steps across that gap are left out.` : ""} Each year's score is the report's three-year average ending in that year.`);
  }).catch(err => d3.select("#jumpsNote").text(`Couldn't load the score history: ${err.message}.`));

  // Steadiest and most changeable: the spread (standard deviation) of each country's yearly scores.
  // Only countries scored in nearly every year count, so a short record can't look steady by accident.
  historyP.then(history => {
    const years = new Set(history.map(d => d.year)), need = years.size - 2;
    const spread = d3.groups(history, d => d.country)
      .filter(([c, v]) => v.length >= need && rank.has(c))
      .map(([country, v]) => ({ country, sd: d3.deviation(v, d => d.score), lo: d3.min(v, d => d.score), hi: d3.max(v, d => d.score), n: v.length }))
      .sort((a, b) => a.sd - b.sd);
    function fillSpread(sel, data) {
      d3.select(sel).selectAll("li").data(data).join("li").html("").append("a")
        .attr("href", d => `country.html?c=${encodeURIComponent(d.country)}`)
        .attr("title", d => `Scores ranged from ${d.lo.toFixed(2)} to ${d.hi.toFixed(2)} over ${d.n} years`)
        .html((d, i) => `<span class="rank">${i + 1}</span><span>${d.country}<small class="muted">${d.lo.toFixed(2)}–${d.hi.toFixed(2)} · ${d.n} years</small></span><span class="score">±${d.sd.toFixed(2)}</span>`);
    }
    fillSpread("#steadiest", spread.slice(0, 10));
    fillSpread("#changeable", spread.slice(-10).reverse());
    const [first, last] = d3.extent(years), gaps = d3.range(first, last + 1).filter(y => !years.has(y));
    d3.select("#steadyNote").text(`How much each country's score has swung between ${first} and ${last}: ± is the standard deviation of its yearly scores, and the small numbers are its lowest and highest. Covers the ${spread.length} countries scored in at least ${need} of the ${years.size} years${gaps.length ? ` (there is no ${gaps.join(" or ")} data)` : ""}.`);
  }).catch(err => d3.select("#steadyNote").text(`Couldn't load the score history: ${err.message}.`));

  // Full table: sort by any column, filter by name and region, and pick the year
  const regionOf = new Map(rows.map(d => [d.country, d.region]));
  // Ranks and region averages are worked out within the chosen year. Countries that are not in the
  // 2025 report have no region in the data, so they show a dash there and in "vs region".
  function tableFor(yearRows) {
    const sorted = [...yearRows].sort((a, b) => b.score - a.score);
    const withRegion = sorted.map(d => ({ ...d, region: regionOf.get(d.country) || "" }));
    const avg = d3.rollup(withRegion.filter(d => d.region), v => d3.mean(v, d => d.score), d => d.region);
    return withRegion.map((d, i) => ({ ...d, rank: i + 1, diff: d.region ? d.score - avg.get(d.region) : NaN }));
  }
  let table = tableFor(rows), tableYear = null; // null = the latest year, from happiness.csv
  const firstDir = { rank: 1, country: 1, region: 1, score: -1, diff: -1 };
  let sortKey = "rank", sortDir = 1;
  let shown = table; // rows currently in the table, in display order (what the CSV export saves)
  // Missing values (no region) always sort last, whichever way the column is sorted
  const blank = v => v === "" || Number.isNaN(v);
  const compare = (a, b) => (blank(a[sortKey]) - blank(b[sortKey]))
    || (d3.ascending(a[sortKey], b[sortKey]) * sortDir) || a.rank - b.rank;

  const regionSel = d3.select("#tableRegion");
  regionSel.selectAll("option").data(["", ...[...regions.keys()].sort()]).join("option")
    .attr("value", d => d).text(d => d || "All regions");

  function drawTable() {
    const needle = d3.select("#tableSearch").property("value").trim().toLowerCase();
    const region = regionSel.property("value");
    shown = table
      .filter(d => d.country.toLowerCase().includes(needle) && (!region || d.region === region))
      .sort(compare);

    const total = table.length, when = tableYear ? ` scored in ${tableYear}` : "";
    d3.select("#tableCount").text(shown.length === total ? `All ${total} countries${when}`
      : shown.length ? `${shown.length} of ${total} countries${when}` : "No countries match.");
    d3.select("#tableCsv").property("disabled", !shown.length);
    d3.selectAll(".rank-table th").attr("aria-sort", function () {
      return this.dataset.k === sortKey ? (sortDir > 0 ? "ascending" : "descending") : null;
    });

    // Rows are rebuilt on every draw, since rank, score and "vs region" change with the year
    const tr = d3.select("#tableBody").selectAll("tr").data(shown, d => d.country).join("tr").html("");
    tr.append("td").append("span").attr("class", "rank").text(d => d.rank);
    tr.append("td").each(function (d) {
      // Only countries in the latest data have a place on the map page
      const cell = d3.select(this);
      if (rank.has(d.country)) cell.append("a").attr("href", `index.html?c=${encodeURIComponent(d.country)}`).text(d.country);
      else cell.text(d.country);
    });
    tr.append("td").attr("class", "col-region muted").text(d => d.region || "–");
    tr.append("td").attr("class", "num").append("span").attr("class", "score").text(d => d.score.toFixed(2));
    tr.append("td").attr("class", "num").append("span")
      .attr("class", d => blank(d.diff) ? "muted" : d.diff >= 0 ? "badge green" : "badge")
      .text(d => blank(d.diff) ? "–" : `${d.diff >= 0 ? "+" : "−"}${Math.abs(d.diff).toFixed(2)}`);
    tr.order();
  }

  d3.selectAll(".rank-table th button").on("click", function () {
    const k = this.parentNode.dataset.k;
    sortDir = k === sortKey ? -sortDir : firstDir[k];
    sortKey = k;
    drawTable();
    saveUrlSoon();
  });
  d3.select("#tableSearch").on("input", () => { drawTable(); saveUrlSoon(); });
  regionSel.on("change", () => { drawTable(); saveUrlSoon(); });

  // Shareable links: ?year=, ?region=, ?q= (search) and ?sort= (a column, with "-" in front for descending).
  // Settings left at their defaults stay out of the link, and values the table doesn't have are ignored.
  const query = new URLSearchParams(location.search);
  let linkYear = query.get("year"); // held until the history file has loaded
  if (regions.has(query.get("region"))) regionSel.property("value", query.get("region"));
  d3.select("#tableSearch").property("value", query.get("q") || "");
  const [, minus, linkSort] = /^(-?)(.*)$/.exec(query.get("sort") || "");
  if (Object.hasOwn(firstDir, linkSort)) { sortKey = linkSort; sortDir = minus ? -1 : 1; }

  function shareUrl() {
    const q = new URLSearchParams(), needle = d3.select("#tableSearch").property("value").trim(), region = regionSel.property("value");
    if (tableYear || linkYear) q.set("year", tableYear || linkYear);
    if (region) q.set("region", region);
    if (needle) q.set("q", needle);
    if (sortKey !== "rank" || sortDir !== 1) q.set("sort", (sortDir < 0 ? "-" : "") + sortKey);
    const qs = q.toString();
    return location.pathname + (qs ? "?" + qs : "");
  }
  let urlTimer = 0;
  function saveUrlSoon() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => history.replaceState(null, "", shareUrl() + location.hash), 300);
  }
  // The copied link ends in #all so it opens at the table rather than the top of the page
  d3.select("#tableShare").on("click", () => {
    const btn = d3.select("#tableShare");
    const done = msg => { btn.text(msg); setTimeout(() => btn.text("Copy link"), 1600); };
    clearTimeout(urlTimer);
    history.replaceState(null, "", shareUrl() + "#all");
    if (navigator.clipboard) navigator.clipboard.writeText(location.origin + shareUrl() + "#all").then(() => done("Copied"), () => done("Use address bar"));
    else done("Use address bar");
  });

  // Year picker: the latest year comes from happiness.csv, earlier ones from the history file
  const yearSel = d3.select("#tableYear");
  historyP.then(history => {
    const byYear = d3.group(history, d => d.year);
    const [latest, ...earlier] = [...byYear.keys()].sort(d3.descending); // the newest history year matches happiness.csv
    yearSel.selectAll("option").data(["", ...earlier]).join("option")
      .attr("value", d => d).text(d => d ? String(d) : `${latest} (latest)`);
    function setYear() {
      tableYear = +yearSel.property("value") || null;
      table = tableYear ? tableFor(byYear.get(tableYear)) : tableFor(rows);
      d3.select("#tableBadge").text(tableYear ? `Scores for ${tableYear}` : "WHR 2025");
      drawTable();
    }
    yearSel.property("disabled", false).on("change", () => { setYear(); saveUrlSoon(); });
    if (earlier.includes(+linkYear)) { yearSel.property("value", +linkYear); setYear(); }
    linkYear = null;
    // The lists above the table have only just filled in, so line a #all link up with the table again
    if (location.hash === "#all") document.getElementById("all").scrollIntoView();
  }).catch(() => { linkYear = null; yearSel.style("display", "none"); });

  // CSV export: the rows on screen, with the current filter and sort applied
  const csvCell = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  function tableCsv() {
    const lines = shown.map(d => [d.rank, d.country, d.region, d.score.toFixed(2), blank(d.diff) ? "" : d.diff.toFixed(2)].map(csvCell).join(","));
    return ["rank,country,region,score,vs_region_average", ...lines].join("\n") + "\n";
  }
  d3.select("#tableCsv").on("click", () => {
    const region = regionSel.property("value");
    const slug = region ? "-" + region.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([tableCsv()], { type: "text/csv;charset=utf-8" }));
    a.download = `happiness-rankings${tableYear ? "-" + tableYear : ""}${slug}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
  });
  drawTable();
}).catch(err => loadError("#rankings .card", err));
