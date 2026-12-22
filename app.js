import { firebaseConfig } from "./firebase-config.js";

const STORAGE_KEY = "christmas-tournament-v1";
const MINECRAFT_MATCH_TIME_MS = 30 * 60 * 1000;
const CATEGORIES = [
  "Reaction Time",
  "Sequence Memory",
  "Aim Trainer",
  "Number Memory",
  "Verbal Memory",
  "Chimp Test",
  "Visual Memory",
  "Typing"
];
const LEAGUE_CHAMPIONS = `Aatrox,Ahri,Akali,Akshan,Alistar,Ambessa,Amumu,Anivia,Annie,Aphelios,Ashe,Aurelion Sol,Aurora,Azir,Bard,Bel'veth,Blitzcrank,Brand,Braum,Briar,Caitlyn,Camille,Cassiopeia,Cho'Gath,Corki,Darius,Diana,Dr. Mundo,Draven,Ekko,Elise,Evelynn,Ezreal,Fiddlesticks,Fiora,Fizz,Galio,Gangplank,Garen,Gnar,Gragas,Graves,Gwen,Hecarim,Heimerdinger,Hwei,Illaoi,Irelia,Ivern,Janna,Jarvan IV,Jax,Jayce,Jhin,Jinx,K'sante,Kai'Sa,Kalista,Karma,Karthus,Kassadin,Katarina,Kayle,Kayn,Kennen,Kha'Zix,Kindred,Kled,Kog'Maw,LeBlanc,Lee Sin,Leona,Lillia,Lissandra,Locke, Lucian,Lulu,Lux,Malphite,Malzahar,Maokai,Master Yi,Mel,Milio,Miss Fortune,Mordekaiser,Morgana,Naafiri,Nami,Nasus,Nautilus,Neeko,Nidalee,Nilah,Nocturne,Nunu and Willump,Olaf,Orianna,Ornn,Pantheon,Poppy,Pyke,Qiyana,Quinn,Rakan,Rammus,Rek'Sai,Rell,Renata Glasc,Renekton,Rengar,Riven,Rumble,Ryze,Samira,Sejuani,Senna,Seraphine,Sett,Shaco,Shen,Shyvana,Singed,Sion,Sivir,Skarner,Smolder,Sona,Soraka,Swain,Sylas,Syndra,Tahm Kench,Taliyah,Talon,Taric,Teemo,Thresh,Tristana,Trundle,Tryndamere,Twisted Fate,Twitch,Udyr,Urgot,Varus,Vayne,Veigar,Vel'Koz,Vex,Vi,Viego,Viktor,Vladimir,Volibear,Warwick,Wukong,Xayah,Xerath,Xin Zhao,Yasuo,Yone,Yorick,Yunara,Yuumi,Zac,Zaahen,Zed,Zeri,Ziggs,Zilean,Zoe,Zyra`
  .split(",")
  .map(champion => champion.trim());

function emptyLeague(players) {
  return {
    bracket: null,
    currentMatchId: null,
    bannedChamps: Object.fromEntries(players.map(player => [player, []])),
    placements: {}
  };
}

function emptyDarktide() {
  return { eliminationOrder: [] };
}

function emptyMinecraft() {
  return { seed: "", bracket: null, currentMatchId: null, placements: {} };
}

const state = {
  players: ["Byson", "Casey", "Zulu", "Scrib"],
  categoryWinners: {},
  tieBreakChoice: "",
  prelimWinner: "",
  league: emptyLeague(["Byson", "Casey", "Zulu", "Scrib"]),
  darktide: emptyDarktide(),
  minecraft: emptyMinecraft()
};

const pagePath = location.pathname.toLowerCase();
const isLeaguePage = pagePath.endsWith("league.html") || pagePath.endsWith("league-scoreboard.html");
const isDarktidePage = pagePath.endsWith("darktide.html") || pagePath.endsWith("darktide-scoreboard.html");
const isMinecraftPage = pagePath.endsWith("minecraft.html") || pagePath.endsWith("minecraft-scoreboard.html");
const isPointsPage = pagePath.endsWith("points.html") || pagePath.endsWith("points-editor.html");
const isSpectator = pagePath.endsWith("scoreboard.html") || pagePath.endsWith("league-scoreboard.html") || pagePath.endsWith("darktide-scoreboard.html") || pagePath.endsWith("minecraft-scoreboard.html") || pagePath.endsWith("points.html");
const isReadOnlyPage = isSpectator || pagePath.endsWith("points-editor.html");
let firebaseReady = false;
let setFirebaseValue = null;
let remoteUpdateInProgress = false;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function restore(saved) {
  if (!saved || typeof saved !== "object") return;
  if (Array.isArray(saved.players) && saved.players.length === 4) {
    state.players = saved.players;
  }
  const legacyCategories = saved.games?.find(game => game.id === "crucible")?.categoryWinners;
  state.categoryWinners = saved.categoryWinners || legacyCategories || {};
  state.tieBreakChoice = saved.tieBreakChoice || "";
  state.prelimWinner = state.players.includes(saved.prelimWinner) ? saved.prelimWinner : "";
  if (saved.league && typeof saved.league === "object") {
    state.league = {
      bracket: saved.league.bracket || null,
      currentMatchId: saved.league.currentMatchId || null,
      bannedChamps: Object.fromEntries(state.players.map(player => [
        player,
        Array.isArray(saved.league.bannedChamps?.[player]) ? saved.league.bannedChamps[player] : []
      ])),
      placements: saved.league.placements || {}
    };
  } else {
    state.league = emptyLeague(state.players);
  }
  const eliminationOrder = saved.darktide?.eliminationOrder;
  state.darktide = {
    eliminationOrder: Array.isArray(eliminationOrder)
      ? eliminationOrder.filter((player, index, list) => state.players.includes(player) && list.indexOf(player) === index).slice(0, state.players.length - 1)
      : []
  };
  state.minecraft = saved.minecraft && typeof saved.minecraft === "object"
    ? {
      seed: typeof saved.minecraft.seed === "string" ? saved.minecraft.seed : "",
      bracket: saved.minecraft.bracket || null,
      currentMatchId: saved.minecraft.currentMatchId || null,
      placements: saved.minecraft.placements || {}
    }
    : emptyMinecraft();
}

function categoryCounts() {
  const counts = Object.fromEntries(state.players.map(player => [player, 0]));
  for (const winner of Object.values(state.categoryWinners)) {
    if (Object.prototype.hasOwnProperty.call(counts, winner)) counts[winner] += 1;
  }
  return counts;
}

function currentLeaders(counts) {
  const highest = Math.max(...Object.values(counts));
  return state.players.filter(player => counts[player] === highest);
}

function showStatus(message, kind = "") {
  const status = document.getElementById("connection-status");
  if (!status) return;
  status.className = `connection-status ${kind}`;
  status.textContent = message;
}

function save() {
  persist();
  render();
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (firebaseReady && !remoteUpdateInProgress) {
    setFirebaseValue(state).catch(error => {
      showStatus(`Live sync failed: ${error.message}`, "error");
    });
  }
}

async function connectFirebase() {
  const configured = firebaseConfig.apiKey && firebaseConfig.databaseURL && firebaseConfig.projectId;
  if (!configured) {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        restore(JSON.parse(saved));
      } catch {
        showStatus("Saved results could not be read in this browser.", "error");
        return;
      }
    }
    render();
    showStatus("Saved on this device only. Connect Firebase to share live results across devices.", "local");
    return;
  }

  try {
    const [{ initializeApp }, { getDatabase, ref, set, onValue }] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js")
    ]);
    const app = initializeApp(firebaseConfig);
    const root = ref(getDatabase(app), "tournament");
    setFirebaseValue = value => set(root, value);

    onValue(root, snapshot => {
      const remote = snapshot.val();
      if (remote) {
        restore(remote);
      } else {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          try {
            restore(JSON.parse(saved));
          } catch {
            showStatus("Saved results could not be read in this browser.", "error");
            return;
          }
        }
        if (!isReadOnlyPage) {
          setFirebaseValue(state).catch(error => {
            showStatus(`Could not initialize live results: ${error.message}`, "error");
          });
        }
      }
      remoteUpdateInProgress = true;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      remoteUpdateInProgress = false;
      render();
    }, error => {
      showStatus(`Live sync unavailable: ${error.message}`, "error");
    });

    firebaseReady = true;
    showStatus("Live results connected.", "connected");
  } catch (error) {
    showStatus(`Could not connect to Firebase: ${error.message}`, "error");
  }
}

function renderCategories() {
  const target = document.getElementById("category-list");
  if (!target) return;
  target.innerHTML = CATEGORIES.map((category, index) => {
    const winner = state.categoryWinners[category] || "";
    return `<div class="category-row">
      <span class="category-index">${String(index + 1).padStart(2, "0")}</span>
      <span class="category-name">${escapeHtml(category)}</span>
      ${isSpectator
        ? `<span class="category-winner">${escapeHtml(winner || "Not recorded")}</span>`
        : `<label class="sr-only" for="winner-${index}">Winner for ${escapeHtml(category)}</label>
          <select id="winner-${index}" data-category="${escapeHtml(category)}">
            <option value="">Select winner</option>
            ${state.players.map(player => `<option value="${escapeHtml(player)}" ${winner === player ? "selected" : ""}>${escapeHtml(player)}</option>`).join("")}
          </select>`}
    </div>`;
  }).join("");

  target.querySelectorAll("[data-category]").forEach(select => {
    select.addEventListener("change", () => {
      const hadWinner = Boolean(state.prelimWinner);
      state.categoryWinners[select.dataset.category] = select.value;
      state.prelimWinner = "";
      state.tieBreakChoice = "";
      save();
      if (hadWinner) {
        showStatus("A category result changed. Confirm the prelim winner again to award its event point.", "local");
      }
    });
  });
}

function renderTallies() {
  const target = document.getElementById("category-tally");
  if (!target) return;
  const counts = categoryCounts();
  const leaders = currentLeaders(counts);
  target.innerHTML = state.players.map(player => `
    <div class="tally-row">
      <span class="tally-name">${escapeHtml(player)}${leaders.includes(player) && Object.values(state.categoryWinners).some(Boolean) ? `<span class="leader-note">Current lead</span>` : ""}</span>
      <strong>${counts[player]} <small>${counts[player] === 1 ? "category win" : "category wins"}</small></strong>
    </div>`).join("");
}

function renderOutcome() {
  const target = document.getElementById("prelim-outcome");
  if (!target) return;
  const recordedCount = CATEGORIES.filter(category => state.players.includes(state.categoryWinners[category])).length;
  const allRecorded = recordedCount === CATEGORIES.length;
  const counts = categoryCounts();
  const leaders = currentLeaders(counts);

  if (state.prelimWinner) {
    target.innerHTML = `<p class="outcome-label">Prelim winner</p>
      <h2>${escapeHtml(state.prelimWinner)}</h2>
      <p class="event-point"><span aria-hidden="true">1</span> One event point awarded</p>
      <p class="outcome-note">The category wins decide the prelim. They do not add points to the event total.</p>`;
    return;
  }

  if (!allRecorded) {
    target.innerHTML = `<p class="outcome-label">Prelim result</p>
      <h2>In progress</h2>
      <p class="outcome-note">${recordedCount} of ${CATEGORIES.length} category winners recorded. Category wins are only used to determine the prelim winner.</p>`;
    return;
  }

  const tied = leaders.length > 1;
  target.innerHTML = `<p class="outcome-label">${tied ? "Tie for the lead" : "Current prelim leader"}</p>
    <h2>${tied ? `${leaders.map(escapeHtml).join(" and ")}` : escapeHtml(leaders[0])}</h2>
    <p class="outcome-note">${tied
      ? "Discuss the tie on Discord, then choose who won the prelim."
      : `${counts[leaders[0]]} of ${CATEGORIES.length} category wins.`}</p>
    ${tied && !isSpectator ? `<label class="tie-break-field">Prelim winner after tie-break
      <select id="tie-break-choice">
        <option value="">Choose winner</option>
        ${leaders.map(player => `<option value="${escapeHtml(player)}" ${state.tieBreakChoice === player ? "selected" : ""}>${escapeHtml(player)}</option>`).join("")}
      </select>
    </label>` : ""}
    ${!isSpectator ? `<button class="award-button" id="award-point" ${tied && !state.tieBreakChoice ? "disabled" : ""}>
      Award 1 event point to ${escapeHtml(tied ? state.tieBreakChoice || "the prelim winner" : leaders[0])}
    </button>` : ""}`;

  const tieSelect = target.querySelector("#tie-break-choice");
  if (tieSelect) tieSelect.addEventListener("change", () => {
    state.tieBreakChoice = tieSelect.value;
    save();
  });
  const awardButton = target.querySelector("#award-point");
  if (awardButton) awardButton.addEventListener("click", () => {
    const winner = tied ? state.tieBreakChoice : leaders[0];
    if (!winner || !leaders.includes(winner)) return;
    state.prelimWinner = winner;
    save();
    showStatus("Prelim result saved. The winner has one event point.", "connected");
  });
}

function createLeagueMatch(id, title, players = [null, null]) {
  const wins = {};
  players.filter(Boolean).forEach(player => { wins[player] = 0; });
  return {
    id,
    title,
    players,
    wins,
    champions: {},
    roundHistory: [],
    winner: null,
    loser: null,
    advanced: false
  };
}

function drawLeagueBracket() {
  const players = [...state.players];
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }
  state.league = emptyLeague(state.players);
  state.league.bracket = {
    matches: [
      createLeagueMatch("semi-top", "Bracket 1 · Top branch", [players[0], players[1]]),
      createLeagueMatch("semi-bottom", "Bracket 1 · Bottom branch", [players[2], players[3]]),
      createLeagueMatch("final", "Bracket 2 · First and second", [null, null]),
      createLeagueMatch("third-place", "Losers bracket · Third and fourth", [null, null])
    ]
  };
  state.league.currentMatchId = "semi-top";
}

function leagueMatch(id) {
  return state.league.bracket?.matches.find(match => match.id === id);
}

function matchIsReady(match) {
  return Boolean(match && match.players[0] && match.players[1] && !match.winner);
}

function readyLeagueMatches() {
  const order = ["semi-top", "semi-bottom", "final", "third-place"];
  return order.map(leagueMatch).filter(matchIsReady);
}

function currentLeagueMatch() {
  const current = leagueMatch(state.league.currentMatchId);
  if (matchIsReady(current)) return current;
  const next = readyLeagueMatches()[0] || null;
  state.league.currentMatchId = next?.id || null;
  return next;
}

function matchScore(match) {
  return `${match.wins?.[match.players[0]] || 0} – ${match.wins?.[match.players[1]] || 0}`;
}

function normalizeChampion(champion) {
  return champion.trim().toLocaleLowerCase();
}

function setNextCurrentMatch() {
  const next = readyLeagueMatches()[0];
  state.league.currentMatchId = next?.id || null;
}

function completeLeagueMatch(match, winner) {
  const loser = match.players.find(player => player !== winner);
  match.winner = winner;
  match.loser = loser;

  if (match.id === "semi-top" || match.id === "semi-bottom") {
    const slot = match.id === "semi-top" ? 0 : 1;
    const final = leagueMatch("final");
    const thirdPlace = leagueMatch("third-place");
    final.players[slot] = winner;
    final.wins[winner] = final.wins[winner] || 0;
    thirdPlace.players[slot] = loser;
    thirdPlace.wins[loser] = thirdPlace.wins[loser] || 0;
  } else if (match.id === "final") {
    state.league.placements[winner] = 1;
    state.league.placements[loser] = 2;
  } else if (match.id === "third-place") {
    state.league.placements[winner] = 3;
    state.league.placements[loser] = 4;
  }
  setNextCurrentMatch();
}

function recordLeagueRoundWinner(match, winner) {
  const champions = match.champions || {};
  const selected = Object.fromEntries(match.players.map(player => [player, String(champions[player] || "").trim()]));
  const invalid = match.players.filter(player => !LEAGUE_CHAMPIONS.includes(selected[player]));
  if (invalid.length) {
    showStatus(`Select a champion from the list for ${invalid.join(" and ")} before recording the round.`, "error");
    return;
  }

  for (const player of match.players) {
    const banned = state.league.bannedChamps[player] || [];
    if (banned.some(champion => normalizeChampion(champion) === normalizeChampion(selected[player]))) {
      showStatus(`${selected[player]} is already banned for ${player}. Choose a different champion.`, "error");
      return;
    }
  }

  const round = (match.wins[match.players[0]] || 0) + (match.wins[match.players[1]] || 0) + 1;
  match.wins[winner] = (match.wins[winner] || 0) + 1;
  state.league.bannedChamps[winner].push(selected[winner]);
  match.roundHistory.push({ round, winner, champion: selected[winner] });
  match.champions = {};

  if (match.wins[winner] === 2) completeLeagueMatch(match, winner);
  save();
}

function renderCurrentLeagueMatch() {
  const target = document.getElementById("current-match");
  if (!target) return;
  const bracket = state.league.bracket;
  const match = currentLeagueMatch();

  if (!bracket || !match) {
    const complete = bracket && Object.keys(state.league.placements).length === state.players.length;
    target.innerHTML = complete
      ? `<p class="league-kicker">TOURNAMENT COMPLETE</p><h2>All placements decided</h2><p class="league-muted">See the bracket below for results.</p>`
      : `<p class="league-kicker">CURRENT MATCH</p><h2>${bracket ? "Waiting for bracket slots" : "Bracket not drawn yet"}</h2><p class="league-muted">${bracket ? "Advance both winners to Bracket 2 to start the first-and-second match." : "Draw the bracket when you're ready to begin."}</p>`;
    return;
  }

  const [first, second] = match.players;
  const currentChampions = match.champions || {};
  const choices = match.players.map(player => `${escapeHtml(player)} — ${escapeHtml(currentChampions[player] || "Not selected")}`).join(" <span>·</span> ");
  const options = readyLeagueMatches();
  target.innerHTML = `<div class="current-match-heading">
      <div><p class="league-kicker">CURRENTLY COMPETING</p><h2>${escapeHtml(match.title)} <span>—</span> ${escapeHtml(first)} vs ${escapeHtml(second)}</h2></div>
      ${!isSpectator && options.length > 1 ? `<label class="match-picker-label">Change match<select id="current-match-picker">${options.map(option => `<option value="${option.id}" ${option.id === match.id ? "selected" : ""}>${escapeHtml(option.title)} · ${escapeHtml(option.players[0])} vs ${escapeHtml(option.players[1])}</option>`).join("")}</select></label>` : ""}
    </div>
    <div class="current-match-details">
      <p><span>Score</span><strong>${matchScore(match)}</strong></p>
      <p><span>Current Champions</span><strong class="champion-summary">${choices}</strong></p>
    </div>
    ${!isSpectator ? `<div class="champion-picks">${match.players.map((player, index) => `<div class="champion-field">
      <label for="champion-search-${index}">${escapeHtml(player)}'s champion</label>
      <div class="champion-picker">
        <input id="champion-search-${index}" type="search" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="champion-options-${index}" placeholder="Search champions" data-champion-search="${escapeHtml(player)}" autocomplete="off">
        <div id="champion-options-${index}" class="champion-options" role="listbox" hidden></div>
      </div>
      <p class="selected-champion">Selected: <strong data-selected-champion="${escapeHtml(player)}">${escapeHtml(currentChampions[player] || "None")}</strong></p>
    </div>`).join("")}</div>
      <div class="round-buttons">${match.players.map(player => `<button class="round-button" data-round-winner="${escapeHtml(player)}">${escapeHtml(player)} wins this round</button>`).join("")}</div>` : ""}
    ${match.roundHistory.length ? `<div class="round-history"><span>Rounds won</span>${match.roundHistory.map(result => `<span>Round ${result.round}: ${escapeHtml(result.winner)} (${escapeHtml(result.champion)})</span>`).join("")}</div>` : ""}`;

  const picker = target.querySelector("#current-match-picker");
  if (picker) picker.addEventListener("change", () => {
    state.league.currentMatchId = picker.value;
    save();
  });
  target.querySelectorAll("[data-champion-search]").forEach(input => {
    const player = input.dataset.championSearch;
    const menu = target.querySelector(`#${input.getAttribute("aria-controls")}`);
    const closeMenu = () => {
      menu.hidden = true;
      input.setAttribute("aria-expanded", "false");
    };
    const renderOptions = () => {
      const query = input.value.trim().toLocaleLowerCase();
      const filtered = LEAGUE_CHAMPIONS.filter(champion => champion.toLocaleLowerCase().includes(query));
      const banned = (state.league.bannedChamps[player] || []).map(normalizeChampion);
      if (!filtered.length) {
        menu.innerHTML = `<p class="no-champions">No champions found.</p>`;
      } else {
        menu.innerHTML = filtered.map(champion => {
          const isBanned = banned.includes(normalizeChampion(champion));
          return `<button type="button" class="champion-option ${isBanned ? "is-banned" : ""}" role="option" data-pick-champion="${escapeHtml(champion)}" ${isBanned ? "disabled" : ""}>
            <span>${escapeHtml(champion)}</span>${isBanned ? "<small>Banned</small>" : ""}
          </button>`;
        }).join("");
      }
      menu.hidden = false;
      input.setAttribute("aria-expanded", "true");
      menu.querySelectorAll("[data-pick-champion]:not(:disabled)").forEach(option => {
        option.addEventListener("click", () => {
          match.champions = match.champions || {};
          match.champions[player] = option.dataset.pickChampion;
          input.value = "";
          const selected = [...target.querySelectorAll("[data-selected-champion]")]
            .find(element => element.dataset.selectedChampion === player);
          if (selected) selected.textContent = option.dataset.pickChampion;
          const summary = target.querySelector(".champion-summary");
          if (summary) {
            summary.innerHTML = match.players.map(name => `${escapeHtml(name)} — ${escapeHtml(match.champions[name] || "Not selected")}`).join(" <span>·</span> ");
          }
          persist();
          closeMenu();
        });
      });
    };
    input.addEventListener("focus", renderOptions);
    input.addEventListener("input", renderOptions);
    input.addEventListener("keydown", event => {
      if (event.key === "Escape") closeMenu();
      if (event.key === "ArrowDown") {
        event.preventDefault();
        menu.querySelector(".champion-option:not(:disabled)")?.focus();
      }
      if (event.key === "Enter") {
        event.preventDefault();
        menu.querySelector(".champion-option:not(:disabled)")?.click();
      }
    });
    input.addEventListener("blur", () => {
      setTimeout(() => {
        if (!menu.contains(document.activeElement)) closeMenu();
      }, 100);
    });
  });
  target.querySelectorAll("[data-round-winner]").forEach(button => button.addEventListener("click", () => {
    recordLeagueRoundWinner(match, button.dataset.roundWinner);
  }));
}

function renderSemifinal(match, branchName) {
  const players = match.players;
  return `<article class="bracket-match ${match.id === state.league.currentMatchId ? "match-active" : ""}">
      <div class="bracket-match-heading"><h4>${branchName}</h4><span>${escapeHtml(matchScore(match))}</span></div>
      ${players.map(player => `<div class="bracket-player ${match.winner === player ? "player-won" : ""}">${escapeHtml(player)}${match.winner === player ? `<span>Winner</span>` : ""}</div>`).join("")}
      ${match.winner ? `<div class="bracket-advance">
        <p><strong>${escapeHtml(match.winner)}</strong> advances to Bracket 2 automatically.</p>
        <p>Loser advances to the third/fourth-place match: <strong>${escapeHtml(match.loser)}</strong></p>
      </div>` : ""}
      ${matchIsReady(match) && !isSpectator ? `<button class="text-button play-match" data-play-match="${match.id}">Set as current match</button>` : ""}
    </article>`;
}

function renderFinalMatch(match, slots) {
  return `<article class="bracket-match ${match.id === state.league.currentMatchId ? "match-active" : ""}">
    <div class="bracket-match-heading"><h4>${match.id === "final" ? "First / second place" : "Third / fourth place"}</h4>${match.players.every(Boolean) ? `<span>${escapeHtml(matchScore(match))}</span>` : ""}</div>
    ${slots}
    ${match.winner ? `<p class="bracket-result">Winner: <strong>${escapeHtml(match.winner)}</strong></p>` : ""}
    ${matchIsReady(match) && !isSpectator ? `<button class="text-button play-match" data-play-match="${match.id}">Set as current match</button>` : ""}
  </article>`;
}

function renderLeagueBracket() {
  const target = document.getElementById("league-bracket");
  if (!target) return;
  const bracket = state.league.bracket;
  if (!bracket) {
    target.innerHTML = `<p class="league-muted">The bracket will randomly pair all four competitors into top and bottom branches.</p>`;
    return;
  }

  const top = leagueMatch("semi-top");
  const bottom = leagueMatch("semi-bottom");
  const final = leagueMatch("final");
  const third = leagueMatch("third-place");
  const finalSlots = final.players.map((player, index) => `<div class="drop-slot ${player ? "slot-filled" : ""}">
      <span class="slot-branch">${index === 0 ? "Top branch winner" : "Bottom branch winner"}</span>
      <strong>${escapeHtml(player || "Waiting for semifinal")}</strong>
    </div>`).join("");
  const thirdSlots = third.players.map((player, index) => `<div class="drop-slot slot-filled">
      <span class="slot-branch">${index === 0 ? "Top branch loser · 4th/3rd" : "Bottom branch loser · 4th/3rd"}</span>
      <strong>${escapeHtml(player || "Waiting for semifinal")}</strong>
    </div>`).join("");

  target.innerHTML = `<div class="bracket-board">
    <section class="bracket-stage">
      <h3>Bracket 1</h3>
      <p class="stage-note">Random 1v1 matches</p>
      ${renderSemifinal(top, "Top branch")}
      ${renderSemifinal(bottom, "Bottom branch")}
    </section>
    <section class="bracket-stage">
      <h3>Bracket 2</h3>
      <p class="stage-note">Winners · 1st / 2nd</p>
      ${renderFinalMatch(final, finalSlots)}
    </section>
    <section class="bracket-stage">
      <h3>Losers bracket</h3>
      <p class="stage-note">Semifinal losers · 3rd / 4th</p>
      ${renderFinalMatch(third, thirdSlots)}
    </section>
  </div>`;

  target.querySelectorAll("[data-play-match]").forEach(button => button.addEventListener("click", () => {
    state.league.currentMatchId = button.dataset.playMatch;
    save();
  }));
}

function renderLeagueBans() {
  const target = document.getElementById("league-bans");
  if (!target) return;
  target.innerHTML = state.players.map(player => {
    const champs = state.league.bannedChamps[player] || [];
    return `<div class="ban-row"><strong>${escapeHtml(player)}</strong><span>${champs.length ? champs.map(escapeHtml).join(", ") : "No champions banned"}</span></div>`;
  }).join("");
}

function renderLeagueResults() {
  const target = document.getElementById("league-results");
  if (!target) return;
  if (Object.keys(state.league.placements).length !== state.players.length) {
    target.innerHTML = `<p class="league-muted">League placements are decided when both final matches are complete.</p>`;
    return;
  }
  target.innerHTML = [...state.players]
    .sort((a, b) => state.league.placements[a] - state.league.placements[b])
    .map(player => {
      const place = state.league.placements[player];
      const points = 5 - place;
      return `<div class="placement-result"><span>${place}${place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th"} · ${escapeHtml(player)}</span><strong>${points} ${points === 1 ? "pt" : "pts"}</strong></div>`;
    }).join("");
}

function renderLeague() {
  if (!isLeaguePage) return;
  renderCurrentLeagueMatch();
  renderLeagueBracket();
  renderLeagueBans();
  renderLeagueResults();

  const drawButton = document.getElementById("draw-league-bracket");
  if (drawButton && !isSpectator) {
    drawButton.onclick = () => {
      if (state.league.bracket && !confirm("Redraw the bracket? This clears match scores and champion bans.")) return;
      drawLeagueBracket();
      save();
    };
  }
}

function createMinecraftMatch(id, title, players = [null, null]) {
  return {
    id,
    title,
    players,
    timerEndsAt: null,
    timerRemainingMs: MINECRAFT_MATCH_TIME_MS,
    winner: null,
    loser: null,
    tied: false
  };
}

function drawMinecraftBracket() {
  const players = [...state.players];
  for (let i = players.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [players[i], players[j]] = [players[j], players[i]];
  }
  const seed = state.minecraft.seed;
  state.minecraft = {
    ...emptyMinecraft(),
    seed,
    bracket: {
      matches: [
        createMinecraftMatch("semi-top", "Bracket 1 · Top branch", [players[0], players[1]]),
        createMinecraftMatch("semi-bottom", "Bracket 1 · Bottom branch", [players[2], players[3]]),
        createMinecraftMatch("final", "Bracket 2 · First and second"),
        createMinecraftMatch("third-place", "Losers bracket · Third and fourth")
      ]
    },
    currentMatchId: "semi-top"
  };
}

function minecraftMatch(id) {
  return state.minecraft.bracket?.matches.find(match => match.id === id);
}

function minecraftMatchIsReady(match) {
  return Boolean(match && match.players[0] && match.players[1] && !match.winner && !match.tied);
}

function readyMinecraftMatches() {
  return ["semi-top", "semi-bottom", "final", "third-place"].map(minecraftMatch).filter(minecraftMatchIsReady);
}

function currentMinecraftMatch() {
  const current = minecraftMatch(state.minecraft.currentMatchId);
  if (minecraftMatchIsReady(current)) return current;
  const next = readyMinecraftMatches()[0] || null;
  state.minecraft.currentMatchId = next?.id || null;
  return next;
}

function completeMinecraftMatch(match, winner) {
  const loser = match.players.find(player => player !== winner);
  match.winner = winner;
  match.loser = loser;

  if (match.id === "semi-top" || match.id === "semi-bottom") {
    const slot = match.id === "semi-top" ? 0 : 1;
    const final = minecraftMatch("final");
    const thirdPlace = minecraftMatch("third-place");
    final.players[slot] = winner;
    thirdPlace.players[slot] = loser;
  } else {
    const winnerPlace = match.id === "final" ? 1 : 3;
    state.minecraft.placements[winner] = winnerPlace;
    state.minecraft.placements[loser] = winnerPlace + 1;
  }
  state.minecraft.currentMatchId = readyMinecraftMatches()[0]?.id || null;
}

function recordMinecraftTie(match) {
  if (match.id !== "final" && match.id !== "third-place") return;
  const sharedPlace = match.id === "final" ? 2 : 4;
  match.tied = true;
  for (const player of match.players) state.minecraft.placements[player] = sharedPlace;
  state.minecraft.currentMatchId = readyMinecraftMatches()[0]?.id || null;
  save();
}

function recordMinecraftWinner(match, winner) {
  if (!minecraftMatchIsReady(match) || !match.players.includes(winner)) return;
  completeMinecraftMatch(match, winner);
  save();
}

function minecraftTimerRemaining(match) {
  if (match.timerEndsAt) return Math.max(0, Number(match.timerEndsAt) - Date.now());
  return Math.max(0, Number(match.timerRemainingMs ?? MINECRAFT_MATCH_TIME_MS));
}

function formatMinecraftTime(remainingMs) {
  const totalSeconds = Math.ceil(remainingMs / 1000);
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function renderMinecraftTimer() {
  const match = currentMinecraftMatch();
  const timer = document.getElementById("minecraft-timer");
  const note = document.getElementById("minecraft-timer-note");
  if (!timer || !note || !match) return;
  const remainingMs = minecraftTimerRemaining(match);
  timer.textContent = formatMinecraftTime(remainingMs);
  timer.classList.toggle("timer-expired", remainingMs === 0 && Boolean(match.timerEndsAt));
  note.textContent = match.timerEndsAt
    ? remainingMs === 0
      ? "Time is up. Compare progress and record the result."
      : "The 30-minute match timer is running."
    : "Start the 30-minute timer when the match begins.";
}

function renderCurrentMinecraftMatch() {
  const target = document.getElementById("minecraft-current-match");
  if (!target) return;
  const bracket = state.minecraft.bracket;
  const match = currentMinecraftMatch();

  if (!bracket || !match) {
    const complete = bracket && Object.keys(state.minecraft.placements).length === state.players.length;
    target.innerHTML = complete
      ? `<p class="league-kicker">TOURNAMENT COMPLETE</p><h2>All placements decided</h2><p class="league-muted">See the bracket below for results.</p>`
      : `<p class="league-kicker">CURRENT MATCH</p><h2>${bracket ? "Bracket waiting" : "Bracket not drawn yet"}</h2><p class="league-muted">${bracket ? "A semifinal with no fair winner stays unresolved, so the bracket will not advance until it is decided." : "Draw the bracket when you're ready to begin."}</p>`;
    return;
  }

  const options = readyMinecraftMatches();
  const [first, second] = match.players;
  const remainingMs = minecraftTimerRemaining(match);
  const isExpired = remainingMs === 0 && Boolean(match.timerEndsAt);
  target.innerHTML = `<div class="current-match-heading">
      <div><p class="league-kicker">CURRENTLY COMPETING</p><h2>${escapeHtml(match.title)} <span>—</span> ${escapeHtml(first)} vs ${escapeHtml(second)}</h2></div>
      ${!isSpectator && options.length > 1 ? `<label class="match-picker-label">Change match<select id="minecraft-match-picker">${options.map(option => `<option value="${option.id}" ${option.id === match.id ? "selected" : ""}>${escapeHtml(option.title)} · ${escapeHtml(option.players[0])} vs ${escapeHtml(option.players[1])}</option>`).join("")}</select></label>` : ""}
    </div>
    <div class="minecraft-timer-panel">
      <div><span class="league-kicker">MATCH TIMER</span><strong id="minecraft-timer" class="minecraft-timer ${isExpired ? "timer-expired" : ""}">${formatMinecraftTime(remainingMs)}</strong></div>
      <p id="minecraft-timer-note" class="league-muted">${match.timerEndsAt
        ? isExpired ? "Time is up. Compare progress and record the result." : "The 30-minute match timer is running."
        : "Start the 30-minute timer when the match begins."}</p>
      ${!isSpectator ? `<div class="minecraft-timer-actions">
        <button id="start-minecraft-timer" class="round-button" ${match.timerEndsAt ? "disabled" : ""}>Start 30-minute timer</button>
        <button id="reset-minecraft-timer" class="text-button">Reset timer</button>
      </div>` : ""}
    </div>
    <div class="minecraft-match-result">
      <p class="league-kicker">MATCH RESULT</p>
      ${!isSpectator ? `<div class="minecraft-winner-actions">
        ${match.players.map(player => `<button class="round-button" data-minecraft-winner="${escapeHtml(player)}">Record ${escapeHtml(player)} as winner</button>`).join("")}
        ${match.id === "final" || match.id === "third-place" ? `<button class="text-button" data-minecraft-tie>Shared lower place</button>` : ""}
      </div>
      <p class="league-muted">${match.id === "semi-top" || match.id === "semi-bottom"
        ? "If neither player can fairly be judged ahead, leave the semifinal unresolved; no one advances."
        : "If there is no fair winner, both players receive the lower placement for this match."}</p>` : `<p class="league-muted">${isExpired ? "Time expired; use the progress made to decide the result." : "The organizer records the result when the match is decided."}</p>`}
    </div>`;

  const picker = target.querySelector("#minecraft-match-picker");
  if (picker) picker.addEventListener("change", () => {
    state.minecraft.currentMatchId = picker.value;
    save();
  });
  const startButton = target.querySelector("#start-minecraft-timer");
  if (startButton) startButton.addEventListener("click", () => {
    if (match.timerEndsAt) return;
    match.timerEndsAt = Date.now() + minecraftTimerRemaining(match);
    save();
  });
  const resetTimerButton = target.querySelector("#reset-minecraft-timer");
  if (resetTimerButton) resetTimerButton.addEventListener("click", () => {
    if (match.timerEndsAt && !confirm("Reset this match's 30-minute timer?")) return;
    match.timerEndsAt = null;
    match.timerRemainingMs = MINECRAFT_MATCH_TIME_MS;
    save();
  });
  target.querySelectorAll("[data-minecraft-winner]").forEach(button => button.addEventListener("click", () => {
    recordMinecraftWinner(match, button.dataset.minecraftWinner);
  }));
  const tieButton = target.querySelector("[data-minecraft-tie]");
  if (tieButton) tieButton.addEventListener("click", () => recordMinecraftTie(match));
}

function renderMinecraftMatch(match, title, slotLabels) {
  const isCurrent = match.id === state.minecraft.currentMatchId;
  return `<article class="bracket-match ${isCurrent ? "match-active" : ""}">
      <div class="bracket-match-heading"><h4>${title}</h4>${match.winner ? `<span>Decided</span>` : match.tied ? `<span>Shared place</span>` : ""}</div>
      ${match.players.map((player, index) => `<div class="bracket-player ${match.winner && match.winner === player ? "player-won" : ""}">
        <span class="minecraft-slot-label">${slotLabels[index]}</span><strong>${escapeHtml(player || "Waiting for semifinal")}</strong>${match.winner && match.winner === player ? `<span>Winner</span>` : ""}
      </div>`).join("")}
      ${match.winner ? `<p class="bracket-result">Winner: <strong>${escapeHtml(match.winner)}</strong>; advances to ${match.id === "semi-top" || match.id === "semi-bottom" ? "the next bracket." : `${state.minecraft.placements[match.winner]}${state.minecraft.placements[match.winner] === 1 ? "st" : state.minecraft.placements[match.winner] === 2 ? "nd" : state.minecraft.placements[match.winner] === 3 ? "rd" : "th"} place.`}</p>` : ""}
      ${match.tied ? `<p class="bracket-result">Both players receive ${state.minecraft.placements[match.players[0]]}${state.minecraft.placements[match.players[0]] === 2 ? "nd" : "th"} place.</p>` : ""}
      ${minecraftMatchIsReady(match) && !isCurrent && !isSpectator ? `<button class="text-button play-match" data-minecraft-play="${match.id}">Set as current match</button>` : ""}
    </article>`;
}

function renderMinecraftBracket() {
  const target = document.getElementById("minecraft-bracket");
  if (!target) return;
  if (!state.minecraft.bracket) {
    target.innerHTML = `<p class="league-muted">Draw a random bracket to pair the four competitors into two semifinals.</p>`;
    return;
  }
  const top = minecraftMatch("semi-top");
  const bottom = minecraftMatch("semi-bottom");
  const final = minecraftMatch("final");
  const third = minecraftMatch("third-place");
  target.innerHTML = `<div class="bracket-board">
    <section class="bracket-stage">
      <h3>Bracket 1</h3><p class="stage-note">Random 1v1 matches</p>
      ${renderMinecraftMatch(top, "Top branch", ["Player 1", "Player 2"])}
      ${renderMinecraftMatch(bottom, "Bottom branch", ["Player 1", "Player 2"])}
    </section>
    <section class="bracket-stage">
      <h3>Bracket 2</h3><p class="stage-note">Winners · 1st / 2nd</p>
      ${renderMinecraftMatch(final, "First / second place", ["Top branch winner", "Bottom branch winner"])}
    </section>
    <section class="bracket-stage">
      <h3>Losers bracket</h3><p class="stage-note">Semifinal losers · 3rd / 4th</p>
      ${renderMinecraftMatch(third, "Third / fourth place", ["Top branch loser", "Bottom branch loser"])}
    </section>
  </div>`;
  target.querySelectorAll("[data-minecraft-play]").forEach(button => button.addEventListener("click", () => {
    state.minecraft.currentMatchId = button.dataset.minecraftPlay;
    save();
  }));
}

function renderMinecraftResults() {
  const target = document.getElementById("minecraft-results");
  if (!target) return;
  if (Object.keys(state.minecraft.placements).length !== state.players.length) {
    target.innerHTML = `<p class="league-muted">Final placements appear as matches are decided.</p>`;
    return;
  }
  target.innerHTML = [...state.players]
    .sort((a, b) => state.minecraft.placements[a] - state.minecraft.placements[b] || state.players.indexOf(a) - state.players.indexOf(b))
    .map(player => {
      const place = state.minecraft.placements[player];
      const suffix = place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th";
      const points = 5 - place;
      return `<div class="placement-result"><span>${place}${suffix} · ${escapeHtml(player)}</span><strong>${points} ${points === 1 ? "pt" : "pts"}</strong></div>`;
    }).join("");
}

function pointsForPlacement(place) {
  const numericPlace = Number(place);
  return Number.isInteger(numericPlace) && numericPlace >= 1 && numericPlace <= 4 ? 5 - numericPlace : 0;
}

function darktidePoints(player) {
  const eliminatedAt = state.darktide.eliminationOrder.indexOf(player);
  if (eliminatedAt >= 0) return 5 - (state.players.length - eliminatedAt);
  if (state.darktide.eliminationOrder.length === state.players.length - 1) return 4;
  return 0;
}

function renderPoints() {
  if (!isPointsPage) return;
  const target = document.getElementById("points-table-body");
  if (!target) return;

  const rows = state.players.map(player => {
    const points = {
      prelims: player === state.prelimWinner ? 1 : 0,
      league: pointsForPlacement(state.league.placements[player]),
      darktide: darktidePoints(player),
      minecraft: pointsForPlacement(state.minecraft.placements[player])
    };
    return { player, points, total: Object.values(points).reduce((sum, score) => sum + score, 0) };
  }).sort((a, b) => b.total - a.total || state.players.indexOf(a.player) - state.players.indexOf(b.player));

  let rank = 0;
  let previousTotal = null;
  target.innerHTML = rows.map((row, index) => {
    if (row.total !== previousTotal) rank = index + 1;
    previousTotal = row.total;
    return `<tr>
      <td class="points-rank" data-label="Rank">${rank}</td>
      <th scope="row" data-label="Competitor">${escapeHtml(row.player)}</th>
      <td data-label="Prelims">${row.points.prelims}</td>
      <td data-label="League">${row.points.league}</td>
      <td data-label="Darktide">${row.points.darktide}</td>
      <td data-label="Minecraft">${row.points.minecraft}</td>
      <td class="points-total" data-label="Total">${row.total}</td>
    </tr>`;
  }).join("");
}

function renderMinecraft() {
  if (!isMinecraftPage) return;
  const seedField = document.getElementById("minecraft-seed");
  const generateButton = document.getElementById("generate-minecraft-seed");
  const copyButton = document.getElementById("copy-minecraft-seed");
  if (seedField) seedField.value = state.minecraft.seed;
  if (generateButton && !isSpectator) {
    generateButton.onclick = () => {
      state.minecraft.seed = String(Math.floor(Math.random() * 2_000_000_000));
      save();
    };
  }
  if (copyButton) {
    copyButton.onclick = async () => {
      if (!state.minecraft.seed) {
        showStatus("Generate a seed before copying it.", "error");
        return;
      }
      try {
        await navigator.clipboard.writeText(state.minecraft.seed);
        showStatus("Minecraft seed copied to clipboard.");
      } catch (error) {
        showStatus(`Could not copy the seed: ${error.message}. Select the seed field and copy it manually.`, "error");
      }
    };
  }

  renderCurrentMinecraftMatch();
  renderMinecraftBracket();
  renderMinecraftResults();
  const drawButton = document.getElementById("draw-minecraft-bracket");
  if (drawButton && !isSpectator) {
    drawButton.onclick = () => {
      if (state.minecraft.bracket && !confirm("Redraw the Minecraft bracket? This clears match results and timers.")) return;
      drawMinecraftBracket();
      save();
    };
  }
}

function darktideSurvivors() {
  const eliminated = new Set(state.darktide.eliminationOrder);
  return state.players.filter(player => !eliminated.has(player));
}

function renderDarktide() {
  if (!isDarktidePage) return;
  const active = document.getElementById("darktide-active");
  const order = document.getElementById("darktide-order");
  const results = document.getElementById("darktide-results");
  const eliminationOrder = state.darktide.eliminationOrder;
  const survivors = darktideSurvivors();
  const complete = eliminationOrder.length === state.players.length - 1 && survivors.length === 1;

  active.innerHTML = complete
    ? `<div class="darktide-winner"><span>Last one standing</span><strong>${escapeHtml(survivors[0])}</strong></div>`
    : `<div class="survivor-list">${survivors.map(player => `<div class="survivor-row">
        <strong>${escapeHtml(player)}</strong>
        ${isSpectator ? `<span>Still in</span>` : `<button class="mark-out-button" data-eliminate="${escapeHtml(player)}">Mark out</button>`}
      </div>`).join("")}</div>`;

  order.innerHTML = eliminationOrder.length
    ? eliminationOrder.map((player, index) => {
      const place = state.players.length - index;
      const points = 5 - place;
      return `<div class="elimination-row">
        <span class="elimination-number">${index + 1}</span>
        <strong>${escapeHtml(player)}</strong>
        <span>${place}${place === 2 ? "nd" : place === 3 ? "rd" : "th"} place · ${points} ${points === 1 ? "pt" : "pts"}</span>
      </div>`;
    }).join("")
    : `<p class="darktide-empty">No one has been marked out yet.</p>`;

  const orderedResults = complete
    ? [{ player: survivors[0], place: 1 }, ...eliminationOrder.map((player, index) => ({ player, place: state.players.length - index }))]
        .sort((a, b) => a.place - b.place)
    : [];
  results.innerHTML = orderedResults.length
    ? orderedResults.map(({ player, place }) => {
      const points = 5 - place;
      const suffix = place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th";
      return `<div class="darktide-result-row"><span>${place}${suffix} · ${escapeHtml(player)}</span><strong>${points} ${points === 1 ? "pt" : "pts"}</strong></div>`;
    }).join("")
    : `<p class="darktide-empty">${state.players.length - 1 - eliminationOrder.length} more competitor${state.players.length - 1 - eliminationOrder.length === 1 ? "" : "s"} must be marked out to confirm the final result.</p>`;

  active.querySelectorAll("[data-eliminate]").forEach(button => button.addEventListener("click", () => {
    if (!darktideSurvivors().includes(button.dataset.eliminate) || darktideSurvivors().length <= 1) return;
    state.darktide.eliminationOrder.push(button.dataset.eliminate);
    save();
  }));
  const undoButton = document.getElementById("undo-elimination");
  if (undoButton) {
    undoButton.disabled = eliminationOrder.length === 0;
    undoButton.onclick = () => {
      state.darktide.eliminationOrder.pop();
      save();
    };
  }
  const resetButton = document.getElementById("reset-darktide");
  if (resetButton) {
    resetButton.disabled = eliminationOrder.length === 0;
    resetButton.onclick = () => {
      if (eliminationOrder.length && !confirm("Clear the Darktide elimination order?")) return;
      state.darktide = emptyDarktide();
      save();
    };
  }
}

function render() {
  if (isPointsPage) {
    renderPoints();
    return;
  }
  if (isLeaguePage) {
    renderLeague();
    return;
  }
  if (isMinecraftPage) {
    renderMinecraft();
    return;
  }
  if (isDarktidePage) {
    renderDarktide();
    return;
  }
  renderCategories();
  renderTallies();
  renderOutcome();
}

render();
connectFirebase();
if (isMinecraftPage) setInterval(renderMinecraftTimer, 1000);
