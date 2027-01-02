// The game page: pick which of two countries scores higher, guess one country's score, say whether a
// country's score rose or fell between two years, or rank four countries, with a running score.
// Best streaks are remembered per mode on this device.
// Without the history file the "risen or fallen?" round is hidden; the other rounds still work.
const loadHistory = d3.csv("data/happiness_history.csv", d => ({ country: d.country, year: +d.year, score: +d.score })).catch(() => []);
Promise.all([loadHappiness(), loadHistory]).then(([{ rows, regionOf }, history]) => {
  const url = c => `country.html?c=${encodeURIComponent(c)}`;
  const picks = d3.selectAll("#gamePair .game-pick"), orderPicks = d3.selectAll("#gameOrder .game-pick");
  const CLOSE = 0.5; // a score guess counts when it is within half a point
  const MIN_GAP = 5, MIN_CHANGE = 0.2; // risen-or-fallen rounds: years apart, and the smallest change worth asking about
  const ORDER_GAP = 0.1; // put-in-order rounds: the smallest gap between any two of the four scores
  const PLACES = ["1st", "2nd", "3rd", "4th"];
  const MODES = {
    higher: { title: "Which scores higher?", panel: "#gamePair", next: "Next pair →",
      sub: "Two countries, one guess. Pick the one with the higher happiness score.",
      note: "Pairs never tie. Scores come from the same dataset as the map." },
    score: { title: "Guess the score", panel: "#gameSolo", next: "Next country →",
      sub: `One country at a time. Guess its happiness score; within ${CLOSE} of the real one counts.`,
      note: "Scores run from 0 to 10; most countries sit between 4 and 7.5." },
    trend: { title: "Risen or fallen?", panel: "#gameTrend", next: "Next country →",
      sub: "One country, two years. Did its happiness score go up or down in between?",
      note: `The two years are at least ${MIN_GAP} apart and the score changed by at least ${MIN_CHANGE}. Rises and falls are equally likely. There is no 2013 data.` },
    order: { title: "Put them in order", panel: "#gameOrder", next: "Next four →",
      sub: "Four countries. Choose them from happiest to least happy, then check your order.",
      note: `All four places must be right to score. The scores are at least ${ORDER_GAP} apart.` },
  };
  const BEST_KEY = "whm-game-best";
  let bests = {};
  try { bests = JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) {}
  let mode = "higher", pair, solo, trend, four, chosen, answered, round = 0, right = 0, streak = 0, best = bests[mode] || 0;

  // Two different countries with different scores, so there is always one right answer.
  function draw() {
    let a, b;
    do {
      a = rows[Math.floor(Math.random() * rows.length)];
      b = rows[Math.floor(Math.random() * rows.length)];
    } while (a === b || a.score === b.score);
    return [a, b];
  }

  // Four countries whose scores are all at least ORDER_GAP apart, in the random order they were drawn
  function drawFour() {
    let set;
    do {
      set = d3.shuffle(rows.slice()).slice(0, PLACES.length);
    } while (d3.pairs(d3.sort(set, d => d.score)).some(([a, b]) => b.score - a.score < ORDER_GAP));
    return set;
  }

  // Every pair of years a country could be asked about, split into rises and falls
  const changes = { up: [], down: [] };
  d3.group(history.filter(d => regionOf.has(d.country)), d => d.country).forEach((v, country) => {
    v.forEach(a => v.forEach(b => {
      const diff = b.score - a.score;
      if (b.year - a.year >= MIN_GAP && Math.abs(diff) >= MIN_CHANGE) changes[diff > 0 ? "up" : "down"].push({ country, a, b, diff });
    }));
  });
  const hasTrend = changes.up.length > 0 && changes.down.length > 0;
  // The direction is a coin toss first, so always answering "risen" is no better than guessing.
  function drawTrend() {
    const list = changes[Math.random() < 0.5 ? "up" : "down"];
    return list[Math.floor(Math.random() * list.length)];
  }

  function next() {
    answered = false; round++;
    d3.select("#gameRound").text(`Round ${round}`);
    d3.select("#gameResult").text("");
    d3.select("#gameNext").attr("hidden", "");
    if (mode === "score") {
      solo = rows[Math.floor(Math.random() * rows.length)];
      d3.select("#soloName").text(solo.country);
      d3.select("#soloRegion").text(solo.region);
      d3.select("#soloScore").text("?");
      d3.select("#soloGo").property("disabled", false);
      d3.select("#soloRange").property("disabled", false);
      return;
    }
    if (mode === "trend") {
      trend = drawTrend();
      d3.select("#trendName").text(trend.country);
      d3.select("#trendYears").text(`${regionOf.get(trend.country)} · ${trend.a.year} to ${trend.b.year}`);
      d3.select("#trendScore").text(`${trend.a.score.toFixed(2)} → ?`);
      d3.selectAll("#trendPicks button").property("disabled", false);
      return;
    }
    if (mode === "order") {
      four = drawFour(); chosen = [];
      orderPicks.data(four).attr("class", "game-pick").property("disabled", false);
      orderPicks.select(".game-name").text(d => d.country);
      orderPicks.select(".game-region").text(d => d.region);
      showOrder();
      return;
    }
    pair = draw();
    picks.data(pair).attr("class", "game-pick").property("disabled", false).attr("aria-label", d => `${d.country}, ${d.region}`);
    picks.select(".game-name").text(d => d.country);
    picks.select(".game-region").text(d => d.region);
    picks.select(".game-score").text("?");
  }

  function guess(d) {
    if (answered) return;
    answered = true;
    const win = d3.max(pair, p => p.score), ok = d.score === win;
    score(ok);
    picks.property("disabled", true)
      .classed("right", p => p.score === win)
      .classed("wrong", p => p === d && !ok);
    picks.select(".game-score").text(p => p.score.toFixed(2));
    const [hi, lo] = pair[0].score > pair[1].score ? pair : [pair[1], pair[0]];
    d3.select("#gameResult").html(`${ok ? "Correct!" : "Not this time."} <a href="${url(hi.country)}">${hi.country}</a> scores ${hi.score.toFixed(2)}, ${(hi.score - lo.score).toFixed(2)} above <a href="${url(lo.country)}">${lo.country}</a>.`);
    tally();
    d3.select("#gameNext").attr("hidden", null).node().focus();
  }

  // Guess-the-score round: right when the guess is within CLOSE of the real score
  function guessScore() {
    if (answered) return;
    answered = true;
    const g = +d3.select("#soloRange").property("value"), off = g - solo.score, ok = Math.abs(off) <= CLOSE;
    score(ok);
    d3.select("#soloScore").text(solo.score.toFixed(2));
    d3.select("#soloGo").property("disabled", true);
    d3.select("#soloRange").property("disabled", true);
    d3.select("#gameResult").html(`${ok ? "Close enough!" : "Not this time."} <a href="${url(solo.country)}"></a> scores ${solo.score.toFixed(2)}; you guessed ${g.toFixed(1)}, ${Math.abs(off).toFixed(2)} ${off > 0 ? "too high" : "too low"}.`)
      .select("a").text(solo.country);
    tally();
    d3.select("#gameNext").attr("hidden", null).node().focus();
  }

  // Risen-or-fallen round: dir is 1 for risen, -1 for fallen
  function guessTrend(dir) {
    if (answered) return;
    answered = true;
    const { country, a, b, diff } = trend, ok = Math.sign(diff) === dir;
    score(ok);
    d3.select("#trendScore").text(`${a.score.toFixed(2)} → ${b.score.toFixed(2)}`);
    d3.selectAll("#trendPicks button").property("disabled", true);
    d3.select("#gameResult").html(`${ok ? "Correct!" : "Not this time."} <a href="${url(country)}"></a> ${diff > 0 ? "rose" : "fell"} by ${Math.abs(diff).toFixed(2)}, from ${a.score.toFixed(2)} in ${a.year} to ${b.score.toFixed(2)} in ${b.year}.`)
      .select("a").text(country);
    tally();
    d3.select("#gameNext").attr("hidden", null).node().focus();
  }

  // Put-in-order round: each choice takes the next place, and choosing a country again takes it back out
  function showOrder() {
    const place = d => PLACES[chosen.indexOf(d)];
    orderPicks.attr("aria-pressed", d => chosen.includes(d))
      .attr("aria-label", d => `${d.country}, ${d.region}${place(d) ? `, placed ${place(d)}` : ""}`);
    orderPicks.select(".game-score").text(d => place(d) || "?");
    d3.select("#orderGo").property("disabled", answered || chosen.length < four.length);
  }
  function toggleOrder(d) {
    if (answered) return;
    chosen = chosen.includes(d) ? chosen.filter(c => c !== d) : [...chosen, d];
    showOrder();
  }
  function guessOrder() {
    if (answered || chosen.length < four.length) return;
    answered = true;
    const order = d3.sort(four, (a, b) => b.score - a.score), hits = order.filter((d, i) => chosen[i] === d).length, ok = hits === four.length;
    const said = d => PLACES[chosen.indexOf(d)], real = d => PLACES[order.indexOf(d)];
    score(ok);
    showOrder();
    orderPicks.property("disabled", true)
      .classed("right", d => said(d) === real(d))
      .classed("wrong", d => said(d) !== real(d))
      .attr("aria-label", d => `${d.country}, ${d.score.toFixed(2)}, ${real(d)}. You said ${said(d)}`);
    orderPicks.select(".game-region").text(d => said(d) === real(d) ? `${real(d)}, as you said` : `${real(d)}, you said ${said(d)}`);
    orderPicks.select(".game-score").text(d => d.score.toFixed(2));
    const result = d3.select("#gameResult").text(`${ok ? "Correct!" : `Not this time: ${hits} of ${four.length} in the right place.`} From happiest: `);
    order.forEach((d, i) => {
      result.append("a").attr("href", url(d.country)).text(d.country);
      result.append("span").text(i < order.length - 1 ? ", " : ".");
    });
    tally();
    d3.select("#gameNext").attr("hidden", null).node().focus();
  }

  function score(ok) {
    right += ok; streak = ok ? streak + 1 : 0;
    if (streak > best) {
      best = streak; bests[mode] = best;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(bests)); } catch (e) {}
    }
  }

  function tally() {
    const played = round - !answered;
    d3.select("#gameScore").text(`${right} / ${played}`);
    d3.select("#gamePct").text(played ? `${Math.round(right / played * 100)}% correct` : "No guesses yet");
    d3.select("#gameStreak").text(streak);
    d3.select("#gameBest").text(best);
  }

  function setMode(m) {
    mode = m; round = right = streak = 0; best = bests[mode] || 0;
    d3.selectAll("#gameMode button").classed("on", function () { return this.dataset.m === mode; })
      .attr("aria-checked", function () { return this.dataset.m === mode; });
    const text = MODES[mode];
    Object.values(MODES).forEach(o => d3.select(o.panel).attr("hidden", o === text ? null : ""));
    d3.select("h1").text(text.title);
    d3.select("#gameSub").text(text.sub);
    d3.select("#gameNext").text(text.next);
    d3.select("#gameNote").text(text.note);
    next(); tally();
  }

  picks.on("click", (e, d) => guess(d));
  d3.select("#soloRange").on("input", function () { d3.select("#soloOut").text((+this.value).toFixed(1)); });
  d3.select("#soloGo").on("click", guessScore);
  d3.selectAll("#trendPicks button").on("click", function () { guessTrend(+this.dataset.dir); });
  orderPicks.on("click", (e, d) => toggleOrder(d));
  d3.select("#orderGo").on("click", guessOrder);
  d3.select("#gameNext").on("click", next);
  d3.selectAll("#gameMode button").on("click", function () { setMode(this.dataset.m); });
  // Start over clears this round's score; the remembered best streak stays.
  d3.select("#gameReset").on("click", () => setMode(mode));
  if (!hasTrend) d3.select('#gameMode [data-m="trend"]').attr("hidden", "");
  const asked = new URLSearchParams(location.search).get("mode");
  setMode(Object.hasOwn(MODES, asked) && (asked !== "trend" || hasTrend) ? asked : "higher");
}).catch(err => loadError("#game .card", err));
