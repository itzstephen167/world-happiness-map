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

  let since = () => {}, current = null; // filled in once the score history loads
  function select(region) {
    current = region;
    bars.attr("aria-pressed", d => d === region);
    since(region);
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
  }).catch(err => d3.select("#chgNote").text(`Couldn't load the score history: ${err.message}.`));
}).catch(err => loadError("#regions .card", err));
