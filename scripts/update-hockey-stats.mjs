import fs from "node:fs";
import path from "node:path";

const OUT_FILE = path.resolve(process.cwd(), "hockey-stats.json");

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

async function main() {
  console.log("NHL istatistikleri çekiliyor...");

  // 1) Sezonluk Standings (GF/G, GA/G, GP)
  const standingsData = await fetchJson(
    "https://site.api.espn.com/apis/v2/sports/hockey/nhl/standings"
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
        sv: 90.4, // Lig ortalaması baz değer (manuel override edilebilir)
        rest: 2,  // Varsayılan dinlenmiş
      };
      totalGpg += gf;
      count++;
    }
  }

  // 2) Dünkü maçlardan Back-to-Back (B2B) tespiti
  try {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 1);
    const ymd = d.toISOString().slice(0, 10).replace(/-/g, "");
    const yestData = await fetchJson(
      `https://site.api.espn.com/apis/site/v2/sports/hockey/nhl/scoreboard?dates=${ymd}`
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
    console.log(`Dün oynayan (B2B) takım sayısı: ${playedYesterday.size}`);
  } catch (err) {
    console.warn("B2B kontrolü atlandı:", err.message);
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    leagues: {
      NHL: {
        avgGoals: count > 0 ? Number((totalGpg / count).toFixed(2)) : 3.12,
        teamCount: count,
        teams,
      },
    },
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), "utf8");
  console.log(`Başarılı! ${count} NHL takımı ${OUT_FILE} dosyasına yazıldı.`);
}

main().catch((err) => {
  console.error("Hata:", err);
  process.exit(1);
});
