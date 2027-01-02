import fs from "node:fs";
import path from "node:path";

const OUT_FILE = path.resolve(process.cwd(), "hockey-stats.json");

const LEAGUE_CONFIG = [
  { code: "NHL",   espn: "nhl",   defaultAvg: 3.02, defaultSv: 90.4 },
  { code: "AHL",   espn: "ahl",   defaultAvg: 2.78, defaultSv: 90.3 },
  { code: "SHL",   espn: "shl",   defaultAvg: 2.64, defaultSv: 91.0 },
  { code: "LIIGA", espn: "liiga", defaultAvg: 2.58, defaultSv: 90.8 }
];

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "RinkSci-AI-Updater/1.0" },
  });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

function getStat(stats, names) {
  if (!Array.isArray(stats)) return null;
  for (const name of names) {
    const found = stats.find((s) => s.name === name || s.abbreviation === name);
    if (found && found.value !== undefined && found.value !== null) {
      const n = Number(found.value);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function extractEntries(node, bucket = []) {
  if (!node) return bucket;
  if (Array.isArray(node.standings?.entries)) {
    bucket.push(...node.standings.entries);
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) extractEntries(child, bucket);
  }
  return bucket;
}

async function fetchEspnLeague(cfg) {
  const standingsData = await fetchJson(
    `https://site.api.espn.com/apis/v2/sports/hockey/${cfg.espn}/standings`
  );
  const entries = extractEntries(standingsData);
  const teams = {};
  let totalGpg = 0;
  let count = 0;

  for (const e of entries) {
    const name = e.team?.displayName;
    if (!name) continue;
    const stats = e.stats || [];
    const gp = getStat(stats, ["gamesPlayed", "GP"]) || 1;
    const gfTotal = getStat(stats, ["pointsFor", "goalsFor", "GF"]);
    const gaTotal = getStat(stats, ["pointsAgainst", "goalsAgainst", "GA"]);

    const gf =
      getStat(stats, ["avgPointsFor", "goalsForPerGame"]) ??
      (gfTotal !== null ? gfTotal / gp : null);
    const ga =
      getStat(stats, ["avgPointsAgainst", "goalsAgainstPerGame"]) ??
      (gaTotal !== null ? gaTotal / gp : null);

    if (gf !== null && ga !== null && gf > 0 && ga > 0) {
      teams[name] = {
        short: e.team?.abbreviation || "",
        gp,
        gf: Number(gf.toFixed(2)),
        ga: Number(ga.toFixed(2)),
        sv: cfg.defaultSv,
        rest: 2,
      };
      totalGpg += gf;
      count++;
    }
  }

  // Dünkü maçlardan Back-to-Back (B2B) tespiti
  try {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
    const yestData = await fetchJson(
      `https://site.api.espn.com/apis/site/v2/sports/hockey/${cfg.espn}/scoreboard?dates=${ymd}`
    );
    const playedYesterday = new Set();
    for (const ev of yestData.events || []) {
      const comp = ev.competitions?.[0];
      for (const c of comp?.competitors || []) {
        if (c.team?.displayName) playedYesterday.add(c.team.displayName);
      }
    }
    for (const teamName of playedYesterday) {
      if (teams[teamName]) teams[teamName].rest = 0;
    }
  } catch (_) {}

  return {
    avgGoals: count > 0 ? Number((totalGpg / count).toFixed(2)) : cfg.defaultAvg,
    teamCount: count,
    teams,
  };
}

async function main() {
  const leagues = {};

  for (const cfg of LEAGUE_CONFIG) {
    console.log(`[${cfg.code}] istatistikleri çekiliyor...`);
    try {
      const data = await fetchEspnLeague(cfg);
      if (data.teamCount > 0) {
        leagues[cfg.code] = data;
        console.log(`[${cfg.code}] OK — ${data.teamCount} takım alındı (Ort: ${data.avgGoals}).`);
      } else {
        throw new Error("Takım listesi boş döndü");
      }
    } catch (err) {
      console.warn(`[${cfg.code}] ESPN'den alınamadı (${err.message}). Lig ortalaması (${cfg.defaultAvg}) kullanılacak.`);
      leagues[cfg.code] = {
        avgGoals: cfg.defaultAvg,
        teamCount: 0,
        teams: {},
      };
    }
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    leagues,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), "utf8");
  console.log(`Başarılı! ${OUT_FILE} güncellendi.`);
}

main().catch((err) => {
  console.error("Hata:", err);
  process.exit(1);
});
