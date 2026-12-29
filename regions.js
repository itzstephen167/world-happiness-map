// The regions page: a bar for each region's average, and a click shows its countries.
loadHappiness().then(({ rows, ranked, regions, rank }) => {
  const world = d3.mean(rows, d => d.score);
  const pct = v => `${v / 10 * 100}%`; // scores run from 0 to 10
  const list = [...regions].map(([name, r]) => ({ name, ...r })).sort((a, b) => b.avg - a.avg);

  const url = c => `country.html?c=${encodeURIComponent(c)}`;
  const vs = v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)} vs the world`;

  d3.select("#regionNote").text(`The tick on each bar marks the world average of ${world.toFixed(2)}, across ${rows.length} countries.`);

  const bars = d3.select("#regionBars").selectAll("li").data(list).join("li").append("button")
    .attr("class", "region-bar")
    .on("click", (e, d) => select(d));
  bars.append("span").attr("class", "region-name").text(d => d.name);
  const track = bars.append("span").attr("class", "region-track").attr("aria-hidden", "true");
  track.append("i").attr("class", "fill").style("width", d => pct(d.avg));
  track.append("i").attr("class", "tick").style("left", pct(world));
  bars.append("span").attr("class", "score").text(d => d.avg.toFixed(2));

  const pick = d3.select("#trendPick");
  pick.selectAll("option").data(list).join("option").attr("value", d => d.name).text(d => d.name);
  pick.on("change", function () { select(list.find(d => d.name === this.value)); });

  let since = () => {}, highlight = () => {}, current = null; // filled in once the score history loads
  function select(region) {
    current = region;
    bars.attr("aria-pressed", d => d === region);
    pick.property("value", region.name);
    since(region);
    highlight(region);
    const countries = ranked.filter(d => d.region === region.name);
    d3.select("#regionTitle").text(region.name);
    d3.select("#regionAvg").text(region.avg.toFixed(2));
    d3.select("#regionN").text(`${region.n} ${region.n === 1 ? "country" : "countries"}`);
    d3.select("#regionDiff").text(vs(region.avg - world));
    d3.select("#regionCountries").selectAll("li").data(countries, d => d.country).join(enter => {
      const li = enter.append("li");
      li.append("a").attr("href", d => url(d.country))
        .html(d => `<span class="rank">${rank.get(d.country)}</span><span>${d.country}</span><span class="score">${d.score.toFixed(2)}</span>`);
      return li;
    }).order();
    d3.select("#regionCountries").property("scrollTop", 0);
  }
  select(list[0]);

  // Change since 2011. Countries come and go from the survey, so each region compares only the
  // countries scored in both the first and the latest year, grouped by their current region.
  d3.csv("data/happiness_history.csv", d => ({ country: d.country, year: +d.year, score: +d.score })).then(history => {
    const [y0, y1] = d3.extent(history, d => d.year);
    const at = y => new Map(history.filter(d => d.year === y).map(d => [d.country, d.score]));
    const from = at(y0), to = at(y1);
    const both = rows.filter(d => from.has(d.country) && to.has(d.country));
    const change = d3.rollups(both, v => ({
      from: d3.mean(v, d => from.get(d.country)), to: d3.mean(v, d => to.get(d.country)), n: v.length,
    }), d => d.region).map(([name, r]) => ({ name, ...r, diff: r.to - r.from })).sort((a, b) => b.diff - a.diff);
    const byName = new Map(change.map(d => [d.name, d]));
    const signed = v => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(2)}`;

    d3.select("#chgFrom").text(y0);
    d3.select("#chgTo").text(y1);
    d3.select("#chgBody").selectAll("tr").data(change).join("tr")
      .html(d => `<td>${d.name}</td><td class="num">${d.from.toFixed(2)}</td><td class="num">${d.to.toFixed(2)}</td>`
        + `<td class="num"><span class="badge${d.diff >= 0 ? " green" : ""}">${signed(d.diff)}</span></td><td class="num">${d.n}</td>`);
    const world = signed(d3.mean(both, d => to.get(d.country)) - d3.mean(both, d => from.get(d.country)));
    d3.select("#chgNote").text(`Across all ${both.length} countries scored in both ${y0} and ${y1}, the average moved ${world}. `
      + `Countries missing from either year are left out, so these averages can differ from the bars above.`);

    // The selected region's panel gets its own change line too.
    since = region => { const c = byName.get(region.name);
      d3.select("#regionSince").text(c ? `${signed(c.diff)} since ${y0}, across ${c.n} ${c.n === 1 ? "country" : "countries"} scored both years` : ""); };
    since(current);
    drawTrends(history);
  }).catch(err => d3.selectAll("#chgNote, #regTrendNote").text(`Couldn't load the score history: ${err.message}.`));

  // Every region's average by year. Only countries scored in every report count, so a line never moves
  // just because a country joined or left the survey. Lines only join years that follow each other, so 2013 shows as a gap.
  function drawTrends(history) {
    const reports = [...new Set(history.map(d => d.year))].sort(d3.ascending), years = d3.extent(reports);
    const all = d3.range(years[0], years[1] + 1);
    const scores = d3.rollup(history, v => new Map(v.map(d => [d.year, d.score])), d => d.country);
    const steady = rows.filter(d => scores.has(d.country) && reports.every(t => scores.get(d.country).has(t)));
    const trends = d3.groups(steady, d => d.region).map(([name, v]) => {
      const points = all.map(year => ({ name, year, avg: reports.includes(year) ? d3.mean(v, d => scores.get(d.country).get(year)) : undefined }));
      const known = points.filter(d => d.avg !== undefined);
      return { name, n: v.length, points, known, last: known[known.length - 1] };
    }).sort((a, b) => b.last.avg - a.last.avg);

    const [lo, hi] = d3.extent(trends.flatMap(d => d.known), d => d.avg);
    const x = d3.scaleLinear(years, [46, 490]), y = d3.scaleLinear([lo - .2, hi + .2], [360, 16]);
    const chart = d3.select("#regTrend");
    // Phones hide the names at the line ends, so the space kept for them goes too.
    const phone = matchMedia("(max-width: 640px)"), fit = () => chart.attr("viewBox", `0 0 ${phone.matches ? 510 : 720} 400`);
    phone.addEventListener("change", fit);
    fit();
    chart.append("g").attr("class", "dist-axis").attr("transform", "translate(46,0)")
      .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".1f")).tickSize(-444)).select(".domain").remove();
    chart.append("g").attr("class", "dist-axis").attr("transform", "translate(0,366)")
      .call(d3.axisBottom(x).tickValues(all).tickFormat(d => d % 2 ? "" : d).tickSize(4));

    // Names sit at the line ends, nudged down where two would overlap, then back up if the last runs off the chart.
    trends.forEach((d, i) => { d.at = Math.max(y(d.last.avg), i ? trends[i - 1].at + 16 : 0); });
    d3.range(trends.length - 1, -1, -1).forEach(i => { trends[i].at = Math.min(trends[i].at, i === trends.length - 1 ? 360 : trends[i + 1].at - 16); });

    const line = d3.line().defined(d => d.avg !== undefined).x(d => x(d.year)).y(d => y(d.avg));
    const region = chart.append("g").selectAll("g").data(trends, d => d.name).join("g").attr("class", "reg-trend")
      .on("click", (e, d) => select(list.find(r => r.name === d.name)));
    region.append("title").text(d => d.name);
    region.append("path").attr("class", "reg-hit").attr("d", d => line(d.points));
    region.append("path").attr("class", "trend-line").attr("d", d => line(d.points));
    region.selectAll("circle").data(d => d.known).join("circle").attr("class", "trend-dot")
      .attr("cx", d => x(d.year)).attr("cy", d => y(d.avg)).attr("r", 4.5)
      .append("title").text(d => `${d.name}, ${d.year}: ${d.avg.toFixed(2)}`);
    region.append("text").attr("class", "dist-label").attr("x", 502).attr("y", d => d.at).attr("dy", ".35em").text(d => d.name);

    d3.select("#regTrendHead").html(`<th scope="col">Region</th>` + all.map(t => `<th scope="col" class="num">${t}</th>`).join(""));
    d3.select("#regTrendTable").selectAll("tr").data(trends).join("tr")
      .html(d => `<td>${d.name}</td>` + d.points.map(p => `<td class="num">${p.avg === undefined ? "–" : p.avg.toFixed(2)}</td>`).join(""));

    highlight = r => {
      const d = trends.find(t => t.name === r.name);
      region.classed("on", t => t === d);
      region.filter(t => t === d).raise();
      const top = d3.greatest(d.known, p => p.avg), low = d3.least(d.known, p => p.avg);
      d3.select("#regTrendNote").text(`${d.name} went from ${d.known[0].avg.toFixed(2)} in ${d.known[0].year} to ${d.last.avg.toFixed(2)} in ${d.last.year}, `
        + `with its high in ${top.year} (${top.avg.toFixed(2)}) and its low in ${low.year} (${low.avg.toFixed(2)}). `
        + `Averages cover the ${steady.length} countries scored in every report, ${d.n} of them in this region, so they can differ from the other figures on this page. There was no 2013 data.`);
    };
    highlight(current);
  }
}).catch(err => loadError("#regions .card", err));
