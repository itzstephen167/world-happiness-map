loadHappiness().then(({ rows, ranked, happiness, regionOf, regions, rank, best, worst }) => {
  const names = ranked.map(d => d.country).sort();
  const cmpA = d3.select("#cmpA"), cmpB = d3.select("#cmpB");
  [cmpA, cmpB].forEach(s => s.selectAll("option").data(names).join("option").attr("value", d => d).text(d => d));
  // Defaults to the happiest and least happy; compare.html?a=Finland&b=Togo opens a shared comparison.
  const q = new URLSearchParams(location.search);
  const a0 = happiness.has(q.get("a")) ? q.get("a") : best.country;
  const b0 = happiness.has(q.get("b")) ? q.get("b") : a0 === worst.country ? best.country : worst.country;
  cmpA.property("value", a0);
  cmpB.property("value", b0);
  function compare() {
    const pair = [cmpA.property("value"), cmpB.property("value")];
    d3.select("#cmp").selectAll(".cmp-side").data(pair).join("div").attr("class", "cmp-side")
      .html(n => `<h3></h3>
        <div class="big">${happiness.get(n).toFixed(2)}</div>
        <div class="bar"><i style="width:${(happiness.get(n) / 10) * 100}%"></i></div>
        <p class="muted">Rank ${rank.get(n)} of ${rows.length}</p>
        <p class="muted"></p>`)
      .each(function (n) {
        d3.select(this).select("h3").text(n);
        d3.select(this).select("p:last-child").text(`${regionOf.get(n)} · region avg ${regions.get(regionOf.get(n)).avg.toFixed(2)}`);
      });
    const [a, b] = pair, diff = happiness.get(a) - happiness.get(b);
    // Keep the pair in the URL so the address bar is always a shareable link.
    history.replaceState(null, "", "?" + new URLSearchParams({ a, b }));
    d3.select("#cmpGap").text(a === b ? "Pick two different countries to compare."
      : Math.abs(diff) < 0.005 ? `${a} and ${b} have the same score.`
      : `${diff > 0 ? a : b} scores ${Math.abs(diff).toFixed(2)} points higher than ${diff > 0 ? b : a}.`);
  }
  cmpA.on("change", compare);
  cmpB.on("change", compare);
  compare();

  // Score histories: both countries on one scale. Lines only join years that follow each other, so missing years show as gaps.
  d3.csv("data/happiness_history.csv", d => ({ country: d.country, year: +d.year, score: +d.score })).then(history => {
    const years = d3.extent(history, d => d.year), all = d3.range(years[0], years[1] + 1);
    const scores = d3.rollup(history, v => new Map(v.map(d => [d.year, d.score])), d => d.country);
    const x = d3.scaleLinear(years, [46, 696]);
    const chart = d3.select("#cmpTrend");
    const grid = chart.append("g").attr("class", "dist-axis").attr("transform", "translate(46,0)");
    chart.append("g").attr("class", "dist-axis").attr("transform", "translate(0,222)")
      .call(d3.axisBottom(x).tickValues(all).tickFormat(d => d % 2 ? "" : d).tickSize(4));
    const plot = chart.append("g");

    function drawHistory() {
      const a = cmpA.property("value"), b = cmpB.property("value");
      const sides = (a === b ? [a] : [a, b]).map(name => ({ name, points: all.map(year => ({ name, year, score: scores.get(name).get(year) })) }));
      const known = sides.flatMap(s => s.points.filter(d => d.score !== undefined));
      // At least two points of scale, so a small wobble doesn't look like a collapse.
      const [lo, hi] = d3.extent(known, d => d.score), mid = (lo + hi) / 2, half = Math.max(1, (hi - lo) / 2 + .3);
      const y = d3.scaleLinear([mid - half, mid + half], [216, 26]);
      grid.call(d3.axisLeft(y).ticks(5).tickFormat(d3.format(".1f")).tickSize(-650)).select(".domain").remove();
      const line = d3.line().defined(d => d.score !== undefined).x(d => x(d.year)).y(d => y(d.score));
      const side = plot.selectAll("g").data(sides).join("g").attr("class", (d, i) => i ? "trend-b" : null).html("");
      side.append("path").attr("class", "trend-line").attr("d", d => line(d.points));
      side.selectAll("circle").data(d => d.points.filter(p => p.score !== undefined)).join("circle").attr("class", "trend-dot")
        .attr("cx", d => x(d.year)).attr("cy", d => y(d.score)).attr("r", 4.5)
        .append("title").text(d => `${d.name}, ${d.year}: ${d.score.toFixed(2)}`);

      d3.selectAll("#keyA, #headA").text(a);
      d3.selectAll("#keyB, #headB").text(b);
      const both = a === b ? [] : all.filter(t => scores.get(a).has(t) && scores.get(b).has(t));
      const gap = t => scores.get(a).get(t) - scores.get(b).get(t);
      const words = t => Math.abs(gap(t)) < .005 ? `level in ${t}` : `${gap(t) > 0 ? a : b} led by ${Math.abs(gap(t)).toFixed(2)} in ${t}`;
      d3.select("#cmpTrendNote").text((a === b ? "Pick two different countries to compare their histories."
        : both.length > 1 ? `Between them: ${words(both[0])}, and ${words(both[both.length - 1])}.` : "")
        + " Breaks in a line are years without a score; nobody has one for 2013. Each score is the report's three-year average ending in that year.");
      const cell = v => `<td class="num">${v === undefined ? "–" : `<span class="score">${v.toFixed(2)}</span>`}</td>`;
      d3.select("#cmpTrendTable").selectAll("tr").data(all).join("tr")
        .html(t => `<td>${t}</td>${cell(scores.get(a).get(t))}${cell(scores.get(b).get(t))}`);
    }
    cmpA.on("change.history", drawHistory);
    cmpB.on("change.history", drawHistory);
    drawHistory();
  }).catch(err => d3.select("#cmpTrendNote").text(`Couldn't load the score history: ${err.message}.`));
}).catch(err => loadError("#compare .card", err));
