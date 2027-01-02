import fs from "node:fs";

const API_KEY = process.env.ODDS_API_KEY;
const TODAY = new Date().toISOString().slice(0, 10);

const LEAGUES = [
  { code: "AHL", key: "icehockey_ahl" },
  { code: "SHL", key: "icehockey_sweden_hockey_league" },
  { code: "LIIGA", key: "icehockey_liiga" }
];

function pickBookmaker(bookmakers = []) {
  if (!bookmakers.length) return null;
  // Hem h2h hem totals sunan büroyu önceliklendir
  const both = bookmakers.find(
    b => b.markets?.some(m => m.key === "h2h") && b.markets?.some(m => m.key === "totals")
  );
  return both || bookmakers[0];
}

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
      const bm = pickBookmaker(e.bookmakers || []);
      const h2hMarket = bm?.markets?.find(x => x.key === "h2h");
      const totMarket = bm?.markets?.find(x => x.key === "totals");

      const getOut = (mkt, name) => mkt?.outcomes?.find(o => o.name === name);
      const h2hH = getOut(h2hMarket, e.home_team)?.price ?? null;
      const h2hA = getOut(h2hMarket, e.away_team)?.price ?? null;
      const h2hD = getOut(h2hMarket, "Draw")?.price ?? null;

      const ov = getOut(totMarket, "Over");
      const un = getOut(totMarket, "Under");

      const markets = [];
      if (h2hH > 1 && h2hA > 1) {
        if (h2hD > 1) {
          // 3 yönlü 60 dk 1X2 marketi — sahte 2 yönlü arbitrajı önler
          markets.push({ type: "1X2", home: h2hH, draw: h2hD, away: h2hA });
        } else {
          // Gerçek 2 yönlü (OT/SO dahil) ML marketi
          markets.push({ type: "ML", home: h2hH, away: h2hA });
        }
      }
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
