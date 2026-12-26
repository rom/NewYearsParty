// Fetches more New Year videos from Wikimedia Commons into data/extra/, where the show picks them up.
//   node tools/get-videos.js
// One file at a time. Safe to stop and run again: finished files are skipped.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(process.env.DATA_DIR || path.join(ROOT, 'data'), 'extra');
const SA = 'CC BY-SA 4.0';
const FLASHING = ['budapest', 'malmo', 'jakarta', 'backyard', 'dhaka1', 'dhaka2']; // budapest is measured; the others are fireworks nobody has measured, so warn to be safe
// name, folder, path on Commons, largest ready-made size, English, Swedish, credit
export const CLIPS = [
  ['budapest', 'videos-countdown', 'b/b3/New_Year_countdown_party_in_Budapest.ogv', 1080, 'Countdown party in Budapest', 'Nedräkning på nyårsfest i Budapest', `Elekes Andor, ${SA}`],
  ['london', 'videos-fireworks', "d/d7/New_Year's_Eve_London_fireworks_20-21_01.webm", 1080, 'Fireworks over London, New Year 2021', 'Fyrverkeri över London, nyår 2021', `Acabashi, ${SA}`],
  ['berlin', 'videos-people', '6/69/Berlin-Mitte_from_Drachenberg_during_new_year_celebration_2023_01.webm', 1080, 'New Year seen from Drachenberg, Berlin', 'Nyår sett från Drachenberg, Berlin', 'Leonhard Lenz, CC0'],
  ['bell', 'videos-culture', 'c/c7/Joyanokane-groupringsbell-tokyoarea-jan1-2008.ogv', 720, 'Ringing the temple bell 108 times, Japan', 'Tempelklockan slås 108 gånger, Japan', `Nesnad, ${SA}`],
  ['shishimai', 'videos-culture', '3/3d/Shishimai_-_Japanese_Lion_Dance_-_Hachijoji_matsuri_-_2015_8_8.webm', 1080, 'Shishimai, the Japanese lion dance', 'Shishimai, den japanska lejondansen', `Nesnad, ${SA}`],
  ['tbilisi', 'videos-fireworks', 'a/ae/2025-01-01_New_Year_fireworks_above_Saburtalo_(1).webm', 1080, 'New Year over Tbilisi, Georgia', 'Nyår över Tbilisi, Georgien', `Yuri Samoylov, ${SA}`],
  ['zhongshan', 'videos-fireworks', 'd/d7/Close-up_fireworks_during_Lunar_New_Year_celebration_in_Zhongshan,_China,_2026.webm', 1080, 'Lunar New Year fireworks, Zhongshan, China', 'Månnyårets fyrverkeri i Zhongshan, Kina', 'JaydenChao, CC BY 4.0'],
  ['madeira', 'videos-fireworks', '8/83/Madeira_New_Year_Fireworks_2017.webm', 720, 'New Year in Funchal, Madeira', 'Nyår i Funchal, Madeira', 'Peter Curtis, CC BY 3.0'],
  ['sparklers', 'videos-people', '3/31/Sparklers_-_tokyo_-_2020_8_11.webm', 1080, 'Sparklers in Tokyo', 'Tomtebloss i Tokyo', `Nesnad, ${SA}`],
  ['market', 'videos-culture', 'b/b6/Christmas_Market_in_Germany.webm', 1080, 'A Christmas market in Germany', 'En julmarknad i Tyskland', `Alumni.aserbaidschan, ${SA}`],
  ['malmo', 'videos-people', '4/4c/Nyårsafton_Malmö_2020.webm', 540, 'New Year’s Eve at Möllevången, Malmö, 2020', 'Nyårsafton på Möllevången i Malmö 2020', `Johan Jönsson, ${SA}`],
  ['jakarta', 'videos-people', '0/05/Roman_Candle_Jakarta_NYE2020.webm', 1080, 'New Year’s Eve at Merdeka Square, Jakarta', 'Nyårsafton på Merdekatorget i Jakarta', 'Flip619, CC BY 4.0'],
  ['dhaka1', 'videos-people', '6/6d/New_year_celebrations_in_Dhaka_01.webm', 1080, 'New Year in Dhaka, Bangladesh, 2023', 'Nyår i Dhaka, Bangladesh, 2023', `MdsShakil, ${SA}`],
  ['dhaka2', 'videos-people', '8/86/New_year_celebrations_in_Dhaka_02.webm', 1080, 'New Year in Dhaka, Bangladesh, 2023', 'Nyår i Dhaka, Bangladesh, 2023', `MdsShakil, ${SA}`],
  ['manchester1', 'videos-people', '4/49/Chinese_New_Year_2012_in_Manchester_1.webm', 1080, 'Chinese New Year in Manchester, 2012', 'Kinesiskt nyår i Manchester 2012', `Mike Peel (www.mikepeel.net), ${SA}`],
  ['manchester2', 'videos-people', '9/97/Chinese_New_Year_2012_in_Manchester_2.webm', 1080, 'Chinese New Year in Manchester, 2012', 'Kinesiskt nyår i Manchester 2012', `Mike Peel (www.mikepeel.net), ${SA}`],
  ['manchester3', 'videos-people', 'd/d4/Chinese_New_Year_2012_in_Manchester_3.webm', 1080, 'Chinese New Year in Manchester, 2012', 'Kinesiskt nyår i Manchester 2012', `Mike Peel (www.mikepeel.net), ${SA}`],
  ['toronto', 'videos-people', '3/32/2010_Cavalcade_of_Lights.webm', 720, 'Cavalcade of Lights, Toronto, 2010', 'Ljusfesten Cavalcade of Lights i Toronto 2010', 'Dalton Scavassa, CC BY 3.0'],
  ['backyard', 'videos-fireworks', '9/95/Happy_New_Year.webm', 1080, 'New Year fireworks', 'Nyårsfyrverkeri', `Betty Wills, ${SA}`],
  ['winterswim', 'videos-culture', 'f/f1/2018_Christmas-Eve_Winter-Swimming_for_New_Year_2019.webm', 720, 'A winter swim to greet 2019', 'Vinterbad inför 2019', `Jason M. C. Han, ${SA}`],
];

/** Ready-made versions first (smaller, and every browser we use can play them), then the original. */
export function addresses(file, size) {
  const [a, b, ...n] = file.split('/'), name = encodeURIComponent(n.join('/')), base = 'https://upload.wikimedia.org/wikipedia/commons';
  return [...[1080, 720, 480, 360].filter((s) => s <= size).map((s) => `${base}/transcoded/${a}/${b}/${name}/${name}.${s}p.vp9.webm`), ...(file.endsWith('.webm') ? [`${base}/${a}/${b}/${name}`] : [])];
}
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

async function fetchTo(url, file) {
  for (let turn = 0; turn < 6; turn++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'media-fetch-script/1.0' }, signal: AbortSignal.timeout(15 * 60e3) });
      if (r.status === 404) return false;
      if (r.status === 429 || r.status >= 500) { const s = Math.max(20, Number(r.headers.get('retry-after')) || 30); console.log(`   the server asks us to wait ${s} seconds`); await r.body?.cancel(); await wait(s); continue; }
      if (!r.ok || !/^(video|application\/ogg)/.test(r.headers.get('content-type') || '')) return false;
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(`${file}.part`));
      const size = fs.statSync(`${file}.part`).size, want = Number(r.headers.get('content-length'));
      if (want && size !== want) throw new Error('the download was cut short');
      fs.renameSync(`${file}.part`, file); return size;
    } catch (e) { console.log(`   ${e.cause?.code || e.message}, trying again`); await wait(5); }
  }
  return false;
}

async function main() {
  let ok = 0; const missed = [];
  for (const [i, [name, folder, src, size, en, sv, credit]] of CLIPS.entries()) {
    const dir = path.join(OUT, folder), file = path.join(dir, `${name}.webm`); fs.mkdirSync(dir, { recursive: true });
    console.log(`${i + 1}/${CLIPS.length} ${en}`);
    if (fs.existsSync(file)) { console.log('   already here'); ok++; continue; }
    let got = false; for (const u of addresses(src, size)) if ((got = await fetchTo(u, file))) break;
    fs.rmSync(`${file}.part`, { force: true });
    if (!got) { missed.push(name); console.log('   could not be fetched'); continue; }
    fs.writeFileSync(`${file}.json`, JSON.stringify({ en, sv, credit, ...(FLASHING.includes(name) ? { flash: true } : {}), source: `https://commons.wikimedia.org/wiki/File:${src.split('/').slice(2).join('/')}` }, null, 1));
    console.log(`   ${(got / 1e6).toFixed(1)} MB`); ok++; await wait(2);
  }
  console.log(`\n${ok} of ${CLIPS.length} videos are in ${OUT}`);
  if (missed.length) console.log(`Missing: ${missed.join(', ')}. Run the script again later to fetch them.`);
  console.log('Start the show again, or choose "Reload screens" on the admin page.');
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
