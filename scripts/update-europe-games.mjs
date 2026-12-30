import fs from "node:fs";

const API_KEY = process.env.ELITEPROSPECTS_API_KEY;
const TODAY = new Date().toISOString().slice(0, 10);

const LEAGUES = [
  { code: "AHL", slug: "ahl" },
  { code: "SHL", slug: "shl" },
  { code: "LIIGA", slug: "liiga" },
  { code: "DEL", slug: "del" },
  { code: "NL", slug: "nl" },
  { code: "KHL", slug: "khl" }
];

async function fetchLeague(l) {
  const url = `https://api.eliteprospects.com/v1/games?league=${encodeURIComponent(l.slug)}&date=${TODAY}&limit=25`;
  try {
    const res = await fetch(url, {
      headers: {
        "X-Api-Key": API_KEY,
        "Accept": "application/json"
      }
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.log(`[${l.code}] HTTP ${res.status} — ${txt.slice(0, 150)}`);
      return { ok: false, status: res.status, games: [] };
    }
    const json = await res.json();
    const games = (json.data || []).map(g => ({
      id: `ep-${g.id}`,
      league: l.code,
      dateTime: g.dateTime || null,
      home: g.homeTeam?.name || "Ev Sahibi",
      away: g.visitingTeam?.name || "Deplasman",
      homeScore: g.homeTeamScore ?? null,
      awayScore: g.visitingTeamScore ?? null
    }));
    console.log(`[${l.code}] OK — ${games.length} maç bulundu.`);
    return { ok: true, status: 200, games };
  } catch (err) {
    console.log(`[${l.code}] HATA — ${err.message}`);
    return { ok: false, status: 0, games: [] };
  }
}

async function main() {
  if (!API_KEY) {
    throw new Error("ELITEPROSPECTS_API_KEY secret bulunamadı.");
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
