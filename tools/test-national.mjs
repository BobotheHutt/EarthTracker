// Checks the parsers for the national quake feeds (js/feeds/national-quakes.js) and the Worker's Iceland relay
// (worker/index.js, parseIceland) on samples of each agency's real format. Run: node tools/test-national.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { parseFdsnText, parseBgsRss, parseJmaHypo, mexicoPlace } from '../js/feeds/national-quakes.js';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };

// The Worker is a single pasted file; pull parseIceland out of it without exporting it (Cloudflare only wants the default export).
const src = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseIceland, parsePhilippines, parseMexico });';
const W = vm.runInThisContext(src), { parseIceland } = W;

const ice = parseIceland(`x VI.quakeInfo = [{'t':new Date(2026,12-1,15,4,41,33),'a':'0.22426','lat':'63.952','lon':'-21.937','dep':'0.0','s':'0.4','q':'50.0','dL':'7.7','dD':'SSW','dR':'Helgafell'},{'t':new Date(2026,1-1,3,0,0,7),'a':'1','lat':'64.655','lon':'-17.321','dep':'1.5','s':'-0.3','q':'99.0','dL':'10.0','dD':'E','dR':'Bárðarbunga'}]; y`);
ok(ice.length === 2, `Iceland: ${ice.length} quakes`);
ok(new Date(ice[0].time).toISOString() === '2026-12-15T04:41:33.000Z', `Iceland time ${new Date(ice[0].time).toISOString()} (Iceland is UTC all year)`);
ok(new Date(ice[1].time).toISOString() === '2026-01-03T00:00:07.000Z', 'Iceland January ("1-1" is month 0)');
ok(ice[1].mag === -0.3 && ice[1].reviewed && !ice[0].reviewed && ice[0].place === '7.7 km SSW of Helgafell', 'Iceland size, review flag and place');

const ph = W.parsePhilippines(`<p>Date - Time<br/>(Philippine Time)</p></th></tr>
<!-- enter new event below -->
      <tr><td><span></span><span><a href="2026_Earthquake_Information\\December\\2026_1215_051103_B1.html">
			<span class="auto-style99">15 December 2026 - 01:11 PM</span></a></span></td>
          <td align="center">
		  07.26</td><td align="center">126.47</td><td align="center">007</td><td align="center">2.7</td>
          <td>
		  009<span style="x">
		  km N 51&deg; W of Manay (Davao Oriental)</span></span></td>
		  </tr>
      <tr><td><span>15 December 2026 - 12:05 AM</span></td><td>09.33</td><td>125.63</td><td>024</td><td>1.1</td><td>004 km S 10° E of Place (Prov)</td></tr>
      <tr><td><span>01 December 2026 - 01:24 AM</span></td><td>07.62</td><td>125.77</td><td>017</td><td>2.3</td><td>older</td></tr>`, Date.parse('2026-12-15T06:00:00Z'));
ok(ph.length === 2, `Philippines: ${ph.length} quakes from the last 26 hours (older rows not read)`);
ok(new Date(ph[0].time).toISOString() === '2026-12-15T05:11:30.000Z' && new Date(ph[1].time).toISOString() === '2026-12-14T16:05:30.000Z', `Philippine time is UTC+8, 12 AM is midnight (${ph.map(q => new Date(q.time).toISOString())})`);
ok(ph[0].place === '9 km N 51° W of Manay (Davao Oriental)' && ph[0].lat === 7.26 && ph[0].depth === 7 && ph[0].mag === 2.7, `Philippines place and values (${ph[0].place})`);
ok(ph[0].url === 'https://earthquake.phivolcs.dost.gov.ph/2026_Earthquake_Information/December/2026_1215_051103_B1.html', 'Philippines: bulletin link');

const mx = W.parseMexico(`var epiData1d = [["2026-12-15","0:57:51","17.561","-94.245","190.4","4.4","42 km al SUROESTE de  LAS CHOAPAS, VER"]];
var epiDataPre = [];
var epiData2d = [["2026-12-14","22:44:42","23.017","-109.772","10.6","2.3","8 km al SUROESTE de  SAN JOSE DEL CABO, BCS"],["2026-12-14","22:44:42","23.017","-109.772","10.6","2.3","8 km al SUROESTE de  SAN JOSE DEL CABO, BCS"]];
var epiData3d = [];`);
ok(mx.length === 2, `Mexico: ${mx.length} quakes (a repeated row counted once, empty lists fine)`);
ok(new Date(mx[0].time).toISOString() === '2026-12-15T00:57:51.000Z' && mx[0].place === '42 km al SUROESTE de LAS CHOAPAS, VER' && mx[1].mag === 2.3, `Mexico time and place (${new Date(mx[0].time).toISOString()})`);

ok(mexicoPlace('42 km al SUROESTE de LAS CHOAPAS, VER') === '42 km SW of Las Choapas, VER' && mexicoPlace('8 km al NORTE de CD IXTEPEC, OAX') === '8 km N of Cd Ixtepec, OAX' && mexicoPlace('odd text') === 'odd text', `Mexico place in English (${mexicoPlace('42 km al SUROESTE de LAS CHOAPAS, VER')})`);

const fr = parseFdsnText(`# EventID | Time | Latitude | Longitude | Depth/km | Author | Catalog | Contributor | ContributorID | MagnitudeType | Magnitude | MagnitudeAuthor | EventLocationName | EventType
fr2026vhatbl|2026-12-15T01:51:29.410000Z|-12.9048|45.6553|38.73|PhaseNet|Namazu|REVOSIMA|REVOSIMA|ML|1.657256939|scmag@pitonparvedi|Event of magnitude 1.7, near Mamoudzou (Mayotte)|
fr2026quarry|2026-12-15T10:00:00Z|48.1|7.5|0|a|b|c|d|ML|1.2|x|Quarry near Colmar|quarry blast`);
ok(fr.length === 2 && fr[0].mag === 1.7 && fr[0].magType === 'ML' && Math.abs(fr[0].lat + 12.9048) < 1e-9, 'France: spaced header, magnitude rounded');
ok(fr[0].type === 'earthquake' && fr[1].type === 'quarry blast', 'France: event type kept (quarry blasts are skipped by the clustering)');

const ch = parseFdsnText(`#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType
smi:ch.ethz.sed/sc25a/Event/2026ysalra|2026-12-14T14:25:30.633315|46.31820858265394|7.32933654293949|1.8787597656250006|ndahmen@sc25ag||SED|smi:ch.ethz.sed/sc25a/Event/2026ysalra|MLhc|0.7711890550993039|ndahmen@sc25ag|Sanetschpass VS|earthquake`);
ok(ch.length === 1 && new Date(ch[0].time).toISOString() === '2026-12-14T14:25:30.633Z' && ch[0].mag === 0.8, 'Switzerland: time without a zone is UTC');

const nl = parseFdsnText(`#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType
knmi2026ygli|2026-12-08T07:56:09.099999|53.29|6.928|3.0|||KNMI|knmi2026ygli|MLn|0.930125361829318||Meedhuizen|induced or triggered event`);
ok(nl.length === 1 && nl[0].type === 'earthquake' && nl[0].mag === 0.9, 'Netherlands: induced quakes count as quakes');

const ca = parseFdsnText(`#EventID|Time|Latitude|Longitude|Depth/km|MagType|Magnitude|EventLocationName
ca2026yrny|2026-12-14T08:09:56.000Z|48.2738|-121.2775|1|ML|2.19|77 km ENE of Everett, WA/77 km ENE de Everett, WA`);
ok(ca.length === 1 && ca[0].mag === 2.2 && ca[0].place.startsWith('77 km ENE of Everett, WA/'), 'Canada: its shorter column list');

const uk = parseBgsRss(`<rss><channel><item> <title>UK Earthquake alert : M 1.6 :GYRN GOCH,GWYNEDD, Thu, 10 Dec 2026 00:18:42</title> <description>Origin date/time: Thu, 10 Dec 2026 00:18:42 ; Location: GYRN GOCH,GWYNEDD ; Lat/long: 53.004,-4.342 ; Depth: 8 km ; Magnitude: 1.6</description> <link>http://earthquakes.bgs.ac.uk/earthquakes/recent_events/20261210001842.html</link> <geo:lat>53.004</geo:lat> <geo:long>-4.342</geo:long> </item></channel></rss>`);
ok(uk.length === 1 && new Date(uk[0].time).toISOString() === '2026-12-10T00:18:42.000Z' && uk[0].lat === 53.004 && uk[0].lon === -4.342 && uk[0].mag === 1.6 && uk[0].depth === 8, 'UK: RSS fields');
ok(uk[0].url === 'https://earthquakes.bgs.ac.uk/earthquakes/recent_events/20261210001842.html' && uk[0].id === '20261210001842', 'UK: link and id');
const jp = parseJmaHypo({ type: 'FeatureCollection', features: [
  { type: 'Feature', geometry: { type: 'Point', coordinates: [130.361, 32.239] }, properties: { date: '2026/12/15.13:28', dep: '2.4', mag: '0.2', mj: 'v', place: 'SOUTHERN KUMAMOTO PREF', si: ' ', aflag: ' ', flag: ' ' } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [141.013, 35.599] }, properties: { date: '2026/12/14.00:07:46.94', dep: '38.8', mag: '-0.3', mj: 'V', place: 'NEAR CHOSHI CITY', si: ' ', aflag: '1', flag: 'k' } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [143.533, 40.328] }, properties: { date: '2026/12/14.23:55:59.96', dep: '7.8', mag: '', mj: ' ', place: 'FAR E OFF SANRIKU' } }] });
ok(jp.length === 2, `Japan: ${jp.length} quakes (one without a magnitude skipped)`);
ok(new Date(jp[0].time).toISOString() === '2026-12-15T04:28:30.000Z' && !jp[0].reviewed, `Japan automatic: Japan time, placed mid-minute (${new Date(jp[0].time).toISOString()})`);
ok(new Date(jp[1].time).toISOString() === '2026-12-13T15:07:46.940Z' && jp[1].reviewed && jp[1].mag === -0.3, `Japan reviewed: seconds kept, crosses midnight UTC (${new Date(jp[1].time).toISOString()})`);
ok(jp[0].place === 'Southern Kumamoto Prefecture, Japan' && jp[0].lat === 32.239 && jp[0].lon === 130.361 && jp[0].depth === 2.4 && jp[0].id !== jp[1].id, `Japan place and position (${jp[0].place})`);

const gr = parseFdsnText(`#EventID|Time|Latitude|Longitude|Depth/km|Author|Catalog|Contributor|ContributorID|MagType|Magnitude|MagAuthor|EventLocationName|EventType
noa2026ymgrg|2026-12-15T04:04:17.758371|38.619690|21.709900|11.49841309|K.Fragouli||NOAIG|noa2026ymgrg|MLh|0.4913863056|K.Fragouli|Greece|earthquake`);
ok(gr.length === 1 && gr[0].mag === 0.5 && new Date(gr[0].time).toISOString() === '2026-12-15T04:04:17.758Z', 'Greece: NOA text format');

ok(parseFdsnText('').length === 0 && parseFdsnText('<html>error</html>').length === 0, 'empty or broken answers give no quakes');

console.log(fails ? `\n${fails} failed` : '\nnational feeds: all checks passed');
process.exit(fails ? 1 : 0);
