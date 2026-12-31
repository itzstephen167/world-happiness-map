// One country's page: country.html?c=Finland
loadHappiness().then(({ rows, ranked, happiness, regionOf, regions, rank }) => {
  let name = new URLSearchParams(location.search).get("c");
  const url = c => `country.html?c=${encodeURIComponent(c)}`;
  // The rail's "Random country" link lands here as ?c=random; swap in a real name so the address can be shared.
  if (name === "random") {
    name = ranked[Math.floor(Math.random() * ranked.length)].country;
    history.replaceState(null, "", url(name));
  }

  const pick = d3.select("#cPick");
  pick.selectAll("option").data(["", ...ranked.map(d => d.country).sort()]).join("option")
    .attr("value", d => d).text(d => d || "Choose a country…");
  pick.on("change", function () { if (this.value) location.href = url(this.value); });

  if (!happiness.has(name)) {
    d3.select("#cName").text("Country");
    d3.select("#cMissing").attr("hidden", null);
    return;
  }
  pick.property("value", name);
  document.title = `${name} — World Happiness Map`;
  d3.select("#cBody").attr("hidden", null);

  const score = happiness.get(name), region = regionOf.get(name), reg = regions.get(region), world = d3.mean(rows, d => d.score);
  const vs = (v, label) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)} vs ${label}`;
  d3.select("#cName").text(name);
  d3.select("#cSub").text(region);
  d3.select("#cScore").text(score.toFixed(2));
  d3.select("#cRank").text(rank.get(name));
  d3.select("#cRankOf").text(`of ${rows.length} countries`);
  d3.select("#cRegion").text(reg.avg.toFixed(2));
  d3.select("#cRegionDiff").text(vs(score - reg.avg, `${reg.n} in region`));
  d3.select("#cWorld").text(world.toFixed(2));
  d3.select("#cWorldDiff").text(vs(score - world, "the world"));
  d3.select("#cMap").attr("href", `index.html?c=${encodeURIComponent(name)}`);
  d3.select("#cCompare").attr("href", `compare.html?a=${encodeURIComponent(name)}`);

  function fillList(sel, data) {
    d3.select(sel).selectAll("li").data(data).join("li")
      .attr("class", d => d.country === name ? "current" : null)
      .append("a")
      .attr("href", d => url(d.country))
      .attr("aria-current", d => d.country === name ? "page" : null)
      .html(d => `<span class="rank">${rank.get(d.country)}</span><span>${d.country}</span><span class="score">${d.score.toFixed(2)}</span>`);
  }
  // Three places either side, or more on one side at the very top or bottom.
  const at = rank.get(name) - 1, from = Math.max(0, Math.min(at - 3, ranked.length - 7));
  fillList("#cNear", ranked.slice(from, from + 7));
  d3.select("#cPeersTitle").text(region);
  fillList("#cPeers", ranked.filter(d => d.region === region));
  const here = document.querySelector("#cPeers .current");
  if (here) here.parentNode.scrollTop = here.offsetTop - here.parentNode.offsetTop - 60;

  // Score history. The line only joins years that follow each other, so missing years (2013 for everyone) show as gaps.
  d3.csv("data/happiness_history.csv", d => ({ country: d.country, year: +d.year, score: +d.score })).then(history => {
    const years = d3.extent(history, d => d.year);
    const own = new Map(history.filter(d => d.country === name).map(d => [d.year, d.score]));
    const points = d3.range(years[0], years[1] + 1).map(year => ({ year, score: own.get(year) }));
    // Rank within each year, worked out the same way as the rankings page's year picker (highest score first).
    const yearRank = d3.rollup(history, v => {
      const sorted = [...v].sort((a, b) => b.score - a.score);
      return { at: sorted.findIndex(d => d.country === name) + 1, of: sorted.length };
    }, d => d.year);
    points.forEach(d => { if (d.score !== undefined) d.rank = yearRank.get(d.year); });
    const known = points.filter(d => d.score !== undefined), first = known[0], last = known[known.length - 1];
    // Best and worst by score; on a tie the earlier year is kept.
    const top = known.reduce((a, d) => d.score > a.score ? d : a), bottom = known.reduce((a, d) => d.score < a.score ? d : a);
    const rankText = r => `rank ${r.at} of ${r.of}`;

    // At least two points of scale, so a small wobble doesn't look like a collapse.
    const [lo, hi] = d3.extent(known, d => d.score), mid = (lo + hi) / 2, half = Math.max(1, (hi - lo) / 2 + .3);
    const x = d3.scaleLinear(years, [46, 696]), y = d3.scaleLinear([mid - half, mid + half], [206, 26]);
    const chart = d3.select("#cTrend");
    chart.append("g").attr("class", "dist-axis").attr("transform", "translate(46,0)")
      .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".1f")).tickSize(-650)).select(".domain").remove();
    chart.append("g").attr("class", "dist-axis").attr("transform", "translate(0,212)")
      .call(d3.axisBottom(x).tickValues(d3.range(years[0], years[1] + 1, 1)).tickFormat(d => d % 2 ? "" : d).tickSize(4));
    chart.append("path").attr("class", "trend-line")
      .attr("d", d3.line().defined(d => d.score !== undefined).x(d => x(d.year)).y(d => y(d.score))(points));
    chart.append("g").selectAll("circle").data(known).join("circle").attr("class", "trend-dot")
      .attr("cx", d => x(d.year)).attr("cy", d => y(d.score)).attr("r", 4.5)
      .append("title").text(d => `${d.year}: ${d.score.toFixed(2)}, ${rankText(d.rank)}`);

    const missing = points.filter(d => d.score === undefined).map(d => d.year);
    const gap = missing.length ? ` No score for ${missing.join(", ")}.` : "";
    const change = last.score - first.score;
    if (known.length > 1) d3.select("#cChange").attr("hidden", null).classed("green", change >= 0)
      .text(`${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)} since ${first.year}`);
    d3.select("#cTrendNote").text((known.length > 1
      ? `${name} went from ${first.score.toFixed(2)} in ${first.year} to ${last.score.toFixed(2)} in ${last.year}.`
      : `${name} has one score, ${last.score.toFixed(2)} in ${last.year}.`)
      + (known.length > 1 ? ` Best year ${top.year} (${top.score.toFixed(2)}, ${rankText(top.rank)}); worst year ${bottom.year} (${bottom.score.toFixed(2)}, ${rankText(bottom.rank)}).` : "")
      + `${gap} Each score is the report's three-year average ending in that year.`);
    d3.select("#cTrendTable").selectAll("tr").data(points).join("tr")
      .html(d => {
        const tag = known.length < 2 ? "" : d === top ? ` <span class="badge green">Best</span>` : d === bottom ? ` <span class="badge">Worst</span>` : "";
        return `<td>${d.year}${tag}</td><td class="num">${d.score === undefined ? "–" : `<span class="score">${d.score.toFixed(2)}</span>`}</td>`
          + `<td class="num">${d.rank ? `${d.rank.at} <span class="muted">of ${d.rank.of}</span>` : "–"}</td>`;
      });

    // CSV export: one row per year, as in the table. Years without a score keep their row, with the values left blank.
    const csvCell = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
    function historyCsv() {
      const lines = points.map(d => [name, d.year, ...(d.rank ? [d.score.toFixed(3), d.rank.at, d.rank.of] : ["", "", ""])].map(csvCell).join(","));
      return ["country,year,score,world_rank,countries_ranked", ...lines].join("\n") + "\n";
    }
    d3.select("#cCsv").property("disabled", false).on("click", () => {
      // Accents are dropped rather than the whole letter, so Côte d'Ivoire saves as cote-d-ivoire
      const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([historyCsv()], { type: "text/csv;charset=utf-8" }));
      a.download = `happiness-history-${slug}.csv`;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
    });

    // Similar journeys: the average gap between the two scores over the years both countries have one.
    // Pairs with fewer than eight years in common are left out, so a short history can't win by luck.
    const MIN_SHARED = 8;
    const similar = d3.groups(history.filter(d => d.country !== name && happiness.has(d.country) && own.has(d.year)), d => d.country)
      .filter(([, v]) => v.length >= MIN_SHARED)
      .map(([country, v]) => ({ country, years: v.length, gap: d3.mean(v, d => Math.abs(d.score - own.get(d.year))) }))
      .sort((a, b) => a.gap - b.gap).slice(0, 5);
    d3.select("#cSimilar").attr("hidden", null);
    d3.select("#cSimilarNote").text(similar.length
      ? `The five countries whose scores stayed closest to ${name}'s, by the average gap across the years they share. Choose one to see both histories on one chart.`
      : `${name} has only ${known.length} ${known.length === 1 ? "year" : "years"} of scores, too few to compare fairly. This needs at least ${MIN_SHARED}.`);
    d3.select("#cSimilarList").selectAll("li").data(similar).join("li").append("a")
      .attr("href", d => `compare.html?a=${encodeURIComponent(name)}&b=${encodeURIComponent(d.country)}`)
      .html((d, i) => `<span class="rank">${i + 1}</span><span>${d.country} <span class="muted">${d.years} years</span></span><span class="score">${d.gap.toFixed(2)} apart</span>`);
  }).catch(err => d3.select("#cTrendNote").text(`Couldn't load the score history: ${err.message}.`));
}).catch(err => loadError("#country", err));
