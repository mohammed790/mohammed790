import fs from 'node:fs';
import path from 'node:path';

const USERNAME = process.env.GITHUB_USERNAME || 'mohammed790';
const OUTPUT_PATH = process.env.OUTPUT_PATH || 'dist/contribution-activity.svg';

async function fetchContributionsHtml(username) {
  const res = await fetch(`https://github.com/users/${username}/contributions`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; GitHubActivityGenerator/1.0)',
      Accept: 'text/html',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch contributions for ${username}: HTTP ${res.status}`);
  }
  return res.text();
}

export function parseContributions(html) {
  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const totalFromHeading = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : 0;

  const countById = new Map();
  const tooltipRegex = /<tool-tip[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/g;
  let tipMatch;
  while ((tipMatch = tooltipRegex.exec(html)) !== null) {
    const [, id, text] = tipMatch;
    const numMatch = text.match(/([\d,]+)\s+contribution/i);
    countById.set(id, numMatch ? Number(numMatch[1].replace(/,/g, '')) : 0);
  }

  const days = [];
  const tdRegex = /<td\b[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*>/g;
  let tdMatch;
  while ((tdMatch = tdRegex.exec(html)) !== null) {
    const tag = tdMatch[0];
    const date = tdMatch[1];
    const levelMatch = tag.match(/data-level="(\d)"/);
    const idMatch = tag.match(/id="([^"]+)"/);
    const level = levelMatch ? Number(levelMatch[1]) : 0;
    const count = idMatch && countById.has(idMatch[1]) ? countById.get(idMatch[1]) : level;
    days.push({ date, level, count });
  }

  days.sort((a, b) => a.date.localeCompare(b.date));

  const activeDays = days.filter((d) => d.level > 0 || d.count > 0).length;
  const computedSum = days.reduce((sum, d) => sum + d.count, 0);
  const totalContributions = totalFromHeading || computedSum;

  let longestStreak = 0;
  let running = 0;
  for (const day of days) {
    if (day.level > 0 || day.count > 0) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const day = days[i];
    if (day.level > 0 || day.count > 0) {
      currentStreak += 1;
    } else if (i === days.length - 1) {
      continue;
    } else {
      break;
    }
  }

  return { days, totalContributions, activeDays, longestStreak, currentStreak };
}

export function buildActivitySvg(data, username) {
  const { days, totalContributions, activeDays, longestStreak, currentStreak } = data;

  const width = 1200;
  const height = 278;
  const cellSize = 15;
  const cellGap = 5;
  const step = cellSize + cellGap;

  const gridCells = [];
  let col = 0;
  for (let i = 0; i < days.length; i += 1) {
    const d = days[i];
    const dow = new Date(`${d.date}T00:00:00Z`).getUTCDay();
    if (i > 0 && dow === 0) col += 1;
    gridCells.push({ ...d, col, row: dow });
  }

  const totalCols = Math.max(1, col + 1);
  const gridWidth = totalCols * step - cellGap;
  const startX = Math.round((width - gridWidth) / 2);
  const startY = 92;

  const levelColors = ['#161F33', '#0D4A3E', '#0F766E', '#10B981', '#34D399'];
  const levelStrokes = ['#1E293B', '#115E59', '#14B8A6', '#34D399', '#6EE7B7'];

  const rectsSvg = gridCells
    .map((c) => {
      const x = startX + c.col * step;
      const y = startY + c.row * step;
      const lvl = Math.min(4, Math.max(0, c.level));
      const fill = levelColors[lvl];
      const stroke = levelStrokes[lvl];
      return `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="3.5" fill="${fill}" stroke="${stroke}" stroke-opacity="${lvl > 0 ? '0.65' : '0.45'}" stroke-width="0.8"/>`;
    })
    .join('\n    ');

  const endX = startX + (totalCols - 1) * step + cellSize / 2;
  const beginX = startX + cellSize / 2;
  const rowY = (r) => startY + r * step + cellSize / 2;
  const snakePath = [
    `M ${beginX} ${rowY(1)}`,
    `L ${endX} ${rowY(1)}`,
    `L ${endX} ${rowY(3)}`,
    `L ${beginX} ${rowY(3)}`,
    `L ${beginX} ${rowY(5)}`,
    `L ${endX} ${rowY(5)}`,
    `L ${endX} ${rowY(1)}`,
    `L ${beginX} ${rowY(1)}`,
  ].join(' ');

  const snakeSegments = [
    { r: 6.2, opacity: 1, fill: '#38BDF8', begin: '0s' },
    { r: 5.4, opacity: 0.85, fill: '#60A5FA', begin: '-0.18s' },
    { r: 4.7, opacity: 0.7, fill: '#818CF8', begin: '-0.36s' },
    { r: 4.0, opacity: 0.55, fill: '#A78BFA', begin: '-0.54s' },
    { r: 3.3, opacity: 0.4, fill: '#C084FC', begin: '-0.72s' },
  ]
    .map(
      (seg) => `
    <circle r="${seg.r}" fill="${seg.fill}" fill-opacity="${seg.opacity}">
      <animateMotion dur="16s" repeatCount="indefinite" begin="${seg.begin}" path="${snakePath}" />
    </circle>`
    )
    .join('');

  const updatedDate = new Date().toISOString().slice(0, 10);

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="actBg" x1="0" y1="0" x2="1200" y2="278" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#070B14"/>
      <stop offset="50%" stop-color="#0D1426"/>
      <stop offset="100%" stop-color="#080D1A"/>
    </linearGradient>
    <linearGradient id="actBorder" x1="0" y1="0" x2="1200" y2="278" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#34D399" stop-opacity="0.45"/>
      <stop offset="50%" stop-color="#38BDF8" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#818CF8" stop-opacity="0.45"/>
    </linearGradient>
    <clipPath id="actClip">
      <rect x="2" y="2" width="1196" height="274" rx="18"/>
    </clipPath>
  </defs>

  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.4; }
    }
    .pulse { animation: pulse 2.2s ease-in-out infinite; }
  </style>

  <g clip-path="url(#actClip)">
    <rect x="2" y="2" width="1196" height="274" rx="18" fill="url(#actBg)"/>

    <!-- Header Row -->
    <circle cx="44" cy="42" r="5" fill="#34D399" class="pulse"/>
    <text x="58" y="47" fill="#F8FAFC" font-size="16" font-weight="700" class="sans">
      GitHub Contribution Activity · <tspan fill="#7DD3FC" class="mono">@${username}</tspan>
    </text>

    <!-- Metric Pills -->
    <g transform="translate(566, 24)">
      <rect x="0" y="0" width="182" height="34" rx="10" fill="#0F172A" stroke="#34D399" stroke-opacity="0.4" stroke-width="1"/>
      <text x="91" y="21.5" text-anchor="middle" fill="#6EE7B7" font-size="13" font-weight="700" class="mono">${totalContributions.toLocaleString('en-US')} Contributions</text>

      <rect x="194" y="0" width="136" height="34" rx="10" fill="#0F172A" stroke="#38BDF8" stroke-opacity="0.35" stroke-width="1"/>
      <text x="262" y="21.5" text-anchor="middle" fill="#7DD3FC" font-size="13" font-weight="700" class="mono">${activeDays} Active Days</text>

      <rect x="342" y="0" width="128" height="34" rx="10" fill="#0F172A" stroke="#818CF8" stroke-opacity="0.35" stroke-width="1"/>
      <text x="406" y="21.5" text-anchor="middle" fill="#A5B4FC" font-size="13" font-weight="700" class="mono">Best: ${longestStreak}d</text>

      <rect x="482" y="0" width="118" height="34" rx="10" fill="#0F172A" stroke="#F472B6" stroke-opacity="0.35" stroke-width="1"/>
      <text x="541" y="21.5" text-anchor="middle" fill="#F9A8D4" font-size="13" font-weight="700" class="mono">Streak: ${currentStreak}d</text>
    </g>

    <line x1="36" y1="72" x2="1164" y2="72" stroke="#1E293B" stroke-width="1"/>

    <!-- Contribution Heatmap Grid -->
    ${rectsSvg}

    <!-- Animated Contribution Snake -->
    ${snakeSegments}

    <!-- Footer Legend -->
    <text x="44" y="255" fill="#64748B" font-size="11.5" class="mono">Auto-synced from GitHub Profile · Updated ${updatedDate}</text>

    <g transform="translate(996, 243)">
      <text x="0" y="11" fill="#64748B" font-size="11.5" class="mono">Less</text>
      <rect x="38" y="0" width="13" height="13" rx="3" fill="${levelColors[0]}" stroke="${levelStrokes[0]}" stroke-width="0.8"/>
      <rect x="56" y="0" width="13" height="13" rx="3" fill="${levelColors[1]}" stroke="${levelStrokes[1]}" stroke-width="0.8"/>
      <rect x="74" y="0" width="13" height="13" rx="3" fill="${levelColors[2]}" stroke="${levelStrokes[2]}" stroke-width="0.8"/>
      <rect x="92" y="0" width="13" height="13" rx="3" fill="${levelColors[3]}" stroke="${levelStrokes[3]}" stroke-width="0.8"/>
      <rect x="110" y="0" width="13" height="13" rx="3" fill="${levelColors[4]}" stroke="${levelStrokes[4]}" stroke-width="0.8"/>
      <text x="132" y="11" fill="#64748B" font-size="11.5" class="mono">More</text>
    </g>
  </g>

  <rect x="2" y="2" width="1196" height="274" rx="18" stroke="url(#actBorder)" stroke-width="1.3"/>
</svg>
`;
}

async function main() {
  const html = await fetchContributionsHtml(USERNAME);
  const parsed = parseContributions(html);
  const svg = buildActivitySvg(parsed, USERNAME);

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, svg, 'utf8');
  console.log(
    `Generated ${OUTPUT_PATH} for @${USERNAME}: ${parsed.totalContributions} contributions, ${parsed.activeDays} active days, best streak ${parsed.longestStreak}d, current streak ${parsed.currentStreak}d.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
