import fs from "node:fs";

const API_KEY = process.env.ODDS_API_KEY;
const TODAY = new Date().toISOString().slice(0, 10);

const LEAGUES = [
  { code: "AHL", key: "icehockey_ahl" },
  { code: "SHL", key: "icehockey_sweden_hockey_league" },
  { code: "LIIGA", key: "icehockey_liiga" }
];

async function fetchLeague(l) {
  const url = `https://api.the-odds-api.com/v4/sports/${l.key}/odds/?apiKey=${encodeURIComponent(API_KEY)}&regions=eu&markets=h2h,totals`;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.log(`[${l.code}] HTTP ${res.status} — ${txt.slice(0, 150)}`);
      return { ok: false, status: res.status, games: [] };
    }
    const data = await res.json();
    const games = (data || []).map(e => {
      const bm = e.bookmakers?.[0];
      const get = (k, n) => bm?.markets?.find(x => x.key === k)?.outcomes?.find(o => o.name === n);
      const h2hH = get("h2h", e.home_team)?.price ?? null;
      const h2hA = get("h2h", e.away_team)?.price ?? null;
      const ov = get("totals", "Over");
      const un = get("totals", "Under");

      const markets = [];
      if (h2hH > 1 && h2hA > 1) markets.push({ type: "ML", home: h2hH, away: h2hA });
      if (ov?.price > 1 && un?.price > 1) {
        markets.push({ type: "TOTAL", line: ov.point, over: ov.price, under: un.price });
      }

      return {
        id: `od-${e.id}`,
        league: l.code,
        dateTime: e.commence_time || null,
        home: e.home_team,
        away: e.away_team,
        homeScore: null,
        awayScore: null,
        markets
      };
    });
    console.log(`[${l.code}] OK — ${games.length} maç bulundu.`);
    return { ok: true, status: 200, games };
  } catch (err) {
    console.log(`[${l.code}] HATA — ${err.message}`);
    return { ok: false, status: 0, games: [] };
  }
}

async function main() {
  if (!API_KEY) {
    throw new Error("ODDS_API_KEY secret bulunamadı.");
  }

  const out = {
    updatedAt: new Date().toISOString(),
    date: TODAY,
    leagues: {}
  };

  for (const l of LEAGUES) {
    out.leagues[l.code] = await fetchLeague(l);
  }

  fs.writeFileSync("europe-games.json", JSON.stringify(out, null, 2));
  console.log("europe-games.json dosyası güncellendi.");
}

main();
