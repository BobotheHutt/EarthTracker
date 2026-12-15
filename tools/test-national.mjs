// Checks the parsers for the national quake feeds (js/feeds/national-quakes.js) and the Worker's Iceland relay
// (worker/index.js, parseIceland) on samples of each agency's real format. Run: node tools/test-national.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import { parseFdsnText, parseBgsRss, parseJmaHypo, mexicoPlace, indiaPlace } from '../js/feeds/national-quakes.js';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++; };

// The Worker is a single pasted file; pull parseIceland out of it without exporting it (Cloudflare only wants the default export).
const src = fs.readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8').replace('export default {', 'const __default = {') + '\n;({ parseIceland, parseMexico, parseIndia, parseTaiwan, cwaTime });';
const W = vm.runInThisContext(src), { parseIceland } = W;

const ice = parseIceland(`x VI.quakeInfo = [{'t':new Date(2026,12-1,15,4,41,33),'a':'0.22426','lat':'63.952','lon':'-21.937','dep':'0.0','s':'0.4','q':'50.0','dL':'7.7','dD':'SSW','dR':'Helgafell'},{'t':new Date(2026,1-1,3,0,0,7),'a':'1','lat':'64.655','lon':'-17.321','dep':'1.5','s':'-0.3','q':'99.0','dL':'10.0','dD':'E','dR':'Bárðarbunga'}]; y`);
ok(ice.length === 2, `Iceland: ${ice.length} quakes`);
ok(new Date(ice[0].time).toISOString() === '2026-12-15T04:41:33.000Z', `Iceland time ${new Date(ice[0].time).toISOString()} (Iceland is UTC all year)`);
ok(new Date(ice[1].time).toISOString() === '2026-01-03T00:00:07.000Z', 'Iceland January ("1-1" is month 0)');
ok(ice[1].mag === -0.3 && ice[1].reviewed && !ice[0].reviewed && ice[0].place === '7.7 km SSW of Helgafell', 'Iceland size, review flag and place');

const mx = W.parseMexico(`var epiData1d = [["2026-12-15","0:57:51","17.561","-94.245","190.4","4.4","42 km al SUROESTE de  LAS CHOAPAS, VER"]];
var epiDataPre = [];
var epiData2d = [["2026-12-14","22:44:42","23.017","-109.772","10.6","2.3","8 km al SUROESTE de  SAN JOSE DEL CABO, BCS"],["2026-12-14","22:44:42","23.017","-109.772","10.6","2.3","8 km al SUROESTE de  SAN JOSE DEL CABO, BCS"]];
var epiData3d = [];`);
ok(mx.length === 2, `Mexico: ${mx.length} quakes (a repeated row counted once, empty lists fine)`);
ok(new Date(mx[0].time).toISOString() === '2026-12-15T00:57:51.000Z' && mx[0].place === '42 km al SUROESTE de LAS CHOAPAS, VER' && mx[1].mag === 2.3, `Mexico time and place (${new Date(mx[0].time).toISOString()})`);

ok(mexicoPlace('42 km al SUROESTE de LAS CHOAPAS, VER') === '42 km SW of Las Choapas, VER' && mexicoPlace('8 km al NORTE de CD IXTEPEC, OAX') === '8 km N of Cd Ixtepec, OAX' && mexicoPlace('odd text') === 'odd text', `Mexico place in English (${mexicoPlace('42 km al SUROESTE de LAS CHOAPAS, VER')})`);

const inHtml = `<table><tr> <td>Origin Time</td></tr>
<tr> <td>2026-12-15 23:58:28 IST</td> <td>25.034</td> <td>94.875</td> <td>115</td> <td>3.6 </td> <td>Myanmar</td> <td>41km ENE of Ukhrul, Manipur, India</td> <td><a href="https://riseq.seismo.gov.in/riseq/earthquake/event/YkJ4Rmt0ZGZHMFdTVDhraUZuTXk5UT09/Reviewed" style="color: #002bff;" target="_blank"><b>View</b></a> </td> </tr>
<tr> <td>2026-12-15 4:28:45 IST</td> <td>36.987</td> <td>71.644</td> <td>124</td> <td>2.9 </td> <td>Afghanistan</td> <td>97km E of Fayzabad, Afghanistan</td> <td><a href="https://riseq.seismo.gov.in/riseq/earthquake/event/dGZIUnJO/ab+c=/Automatic" target="_blank"><b>View</b></a> </td> </tr>
<tr> <td>2026-12-15 4:28:45 IST</td> <td>36.987</td> <td>71.644</td> <td>124</td> <td>2.9 </td> <td>Afghanistan</td> <td>97km E of Fayzabad, Afghanistan</td> <td><a href="https://riseq.seismo.gov.in/riseq/earthquake/event/dGZIUnJO/ab+c=/Automatic" target="_blank"><b>View</b></a> </td> </tr>
<tr> <td>2025-12-15 06:10:58 IST</td> <td>36.71</td> <td>71.58</td> <td>22</td> <td>4.0 </td> <td>Afghanistan</td> <td>101km ESE of Fayzabad, Afghanistan</td> <td><a href="https://riseq.seismo.gov.in/riseq/earthquake/event/c2gya3NZ/Reviewed" target="_blank"><b>View</b></a> </td> </tr></table>`;
const ind = W.parseIndia(inHtml);
ok(ind.length === 3, `India: ${ind.length} quakes (a repeated row counted once)`);
ok(new Date(ind[0].time).toISOString() === '2026-12-15T18:28:28.000Z' && new Date(ind[1].time).toISOString() === '2026-12-14T22:58:45.000Z', `India time is IST, UTC+5:30 (${new Date(ind[0].time).toISOString()})`);
ok(ind[0].lat === 25.034 && ind[0].lon === 94.875 && ind[0].depth === 115 && ind[0].mag === 3.6 && ind[0].region === 'Myanmar', 'India: position, depth, size, region');
ok(ind[0].id === 'YkJ4Rmt0ZGZHMFdTVDhraUZuTXk5UT09' && ind[0].reviewed && ind[1].id === 'dGZIUnJO/ab+c=' && !ind[1].reviewed, 'India: id and review status from the quake\'s own link');
ok(ind[0].url.startsWith('https://riseq.seismo.gov.in/riseq/earthquake/event/'), 'India: link to the quake\'s own page');
ok(W.parseIndia(inHtml, Date.parse('2026-12-15T00:00:00Z')).length === 1, 'India: stops at the first row older than "since"');
ok(indiaPlace('41km ENE of Ukhrul, Manipur, India', 'Myanmar') === '41 km ENE of Ukhrul, Manipur, India (Myanmar)'
  && indiaPlace('97km E of Fayzabad, Afghanistan', 'Afghanistan') === '97 km E of Fayzabad, Afghanistan' && indiaPlace('', '') === 'India', 'India place in English');

const tw = W.parseTaiwan({ success: 'true', records: { datasetDescription: 'Earthquake Report', Earthquake: [
  { EarthquakeNo: 115000, ReportType: 'Earthquake Report', Web: 'https://scweb.cwa.gov.tw/en-us/earthquake/details/2026121507580932000',
    EarthquakeInfo: { OriginTime: '2026-12-15 07:58:09', Source: 'CWA', FocalDepth: 15.5,
      Epicenter: { Location: '25.0 km SSE of Hualien County Hall  (Offshore Hualien County)', EpicenterLatitude: 23.77, EpicenterLongitude: 121.67 },
      EarthquakeMagnitude: { MagnitudeType: 'ML', MagnitudeValue: 3.4 } } },
  { EarthquakeNo: 115087, Web: 'https://evil.example/x', EarthquakeInfo: { OriginTime: '2026-12-14 23:10:00', FocalDepth: '30',
      Epicenter: { Location: 'Yilan County', EpicenterLatitude: '24.6', EpicenterLongitude: '121.9' }, EarthquakeMagnitude: { MagnitudeValue: '5.1' } } },
  { EarthquakeNo: 115000, EarthquakeInfo: { OriginTime: '', Epicenter: {}, EarthquakeMagnitude: {} } } ] } });
ok(tw.length === 2, `Taiwan: ${tw.length} quakes (one without a time skipped)`);
ok(new Date(tw[0].time).toISOString() === '2026-12-14T23:58:09.000Z' && new Date(tw[1].time).toISOString() === '2026-12-14T15:10:00.000Z', `Taiwan time is UTC+8 (${new Date(tw[0].time).toISOString()})`);
ok(tw[0].lat === 23.77 && tw[0].depth === 15.5 && tw[0].mag === 3.4 && tw[0].place === '25.0 km SSE of Hualien County Hall (Offshore Hualien County)', 'Taiwan: position, depth, size, place');
ok(tw[0].id === '2026121507580932000' && tw[0].url.startsWith('https://scweb.cwa.gov.tw/') && !tw[0].significant, 'Taiwan small-area report: id from its page');
ok(tw[1].mag === 5.1 && tw[1].significant && tw[1].url === '' && tw[1].id.includes('_'), 'Taiwan numbered report: numbers as text, a foreign link dropped');
const twOld = W.parseTaiwan({ records: { earthquake: [{ earthquakeNo: 112001, web: '', earthquakeInfo: { originTime: '2023-01-01 08:00:00',
  depth: { value: 10 }, epiCenter: { location: 'x', epiCenterLat: { value: 23.1 }, epiCenterLon: { value: 121.2 } }, magnitude: { magnitudeValue: 4.2 } } }] } });
ok(twOld.length === 1 && twOld[0].lat === 23.1 && twOld[0].mag === 4.2 && twOld[0].depth === 10 && new Date(twOld[0].time).toISOString() === '2023-01-01T00:00:00.000Z', 'Taiwan: the older camel-case layout');
ok(W.parseTaiwan(null).length === 0 && W.parseTaiwan({ records: {} }).length === 0, 'Taiwan: empty answers');
ok(cwaTime(Date.parse('2026-12-15T00:00:00Z')) === '2026-12-15T08:00:00', 'Taiwan: API times in Taiwan time');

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
