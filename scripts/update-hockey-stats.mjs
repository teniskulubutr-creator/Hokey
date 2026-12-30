import fs from "node:fs";
import path from "node:path";

const ODDS_API_KEY = process.env.ODDS_API_KEY || "";
const OUT_FILE = path.resolve(process.cwd(), "stats.json");

const SPORTS = [
  { league: "NHL", key: "icehockey_nhl" },
  { league: "AHL", key: "icehockey_ahl" },
  { league: "SHL", key: "icehockey_sweden_hockey_league" },
  { league: "LIIGA", key: "icehockey_liiga" }
];

const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function fetchNhlStandings() {
  const teams = {};
  try {
    const data = await fetchJson("https://site.api.espn.com/apis/v2/sports/hockey/nhl/standings");
    const walk = (entries = []) => {
      for (const ent of entries) {
        const name = ent.team?.displayName || ent.team?.name;
        if (!name) continue;
        const st = ent.stats || [];
        const get = n => { const f = st.find(x => x.name === n); return f ? Number(f.value) : null; };
        const gp = get("gamesPlayed") || 1;
        const gfRaw = get("avgPointsFor") ?? get("pointsFor");
        const gaRaw = get("avgPointsAgainst") ?? get("pointsAgainst");
        if (gfRaw != null && gaRaw != null) {
          const gf = gfRaw > 15 ? gfRaw / gp : gfRaw;
          const ga = gaRaw > 15 ? gaRaw / gp : gaRaw;
          teams[norm(name)] = { name, gf: +gf.toFixed(2), ga: +ga.toFixed(2), sv: 90.4, gp };
        }
      }
    };
    for (const grp of data.children || []) {
      walk(grp.standings?.entries);
      for (const sub of grp.children || []) walk(sub.standings?.entries);
    }
  } catch (e) {
    console.warn("NHL standings çekilemedi:", e.message);
  }
  return teams;
}

async function fetchOddsMatches(teams) {
  if (!ODDS_API_KEY) {
    console.warn("ODDS_API_KEY tanımlı değil, sadece takım istatistikleri yazılıyor.");
    return [];
  }
  const matches = [];
  for (const s of SPORTS) {
    try {
      const url = `https://api.the-odds-api.com/v4/sports/${s.key}/odds/?apiKey=${encodeURIComponent(ODDS_API_KEY)}&regions=eu&markets=h2h,totals`;
      const data = await fetchJson(url);
      for (const e of data) {
        if (!e.bookmakers?.length) continue;
        const bm = e.bookmakers[0];
        const get = (k, n) => bm.markets?.find(x => x.key === k)?.outcomes?.find(o => o.name === n);
        const ov = get("totals", "Over");
        const un = get("totals", "Under");
        const hT = teams[norm(e.home_team)];
        const aT = teams[norm(e.away_team)];
        matches.push({
          id: e.id,
          league: s.league,
          commenceTime: e.commence_time,
          homeTeam: e.home_team,
          awayTeam: e.away_team,
          homeGf: hT?.gf ?? null,
          homeGa: hT?.ga ?? null,
          awayGf: aT?.gf ?? null,
          awayGa: aT?.ga ?? null,
          oddsH: get("h2h", e.home_team)?.price ?? null,
          oddsA: get("h2h", e.away_team)?.price ?? null,
          totalLine: ov?.point ?? null,
          overOdds: ov?.price ?? null,
          underOdds: un?.price ?? null
        });
      }
    } catch (e) {
      console.warn(`${s.league} odds hatası:`, e.message);
    }
  }
  return matches;
}

(async () => {
  const teams = await fetchNhlStandings();
  const matches = await fetchOddsMatches(teams);
  const out = { updatedAt: new Date().toISOString(), teams, matches };
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2), "utf8");
  console.log(`stats.json yazıldı: ${Object.keys(teams).length} takım, ${matches.length} maç.`);
})();
