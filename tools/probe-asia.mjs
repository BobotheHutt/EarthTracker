// Temporary: CWA API spec for the English felt-quake reports and the catalogue.
const t = await (await fetch('https://opendata.cwa.gov.tw/apidoc/v1')).text();
for (const id of ['E-A0016-002:', 'E-A0015-002:']) { const k = t.indexOf(id); console.log('=====', id, '\n' + t.slice(k, k + 3500)); }
const d = t.indexOf('\ndefinitions:'); console.log('defs at', d);
for (const name of ['E-A0016-002', 'E-A0015-002', 'E-A0073']) { let i = -1; while ((i = t.indexOf(name, i + 1)) >= 0) console.log('occurs', name, i); }
const ks = t.search(/\n  E-A0016-002\w*:|\n  EA0016002\w*:/); console.log('def ctx', t.slice(ks, ks + 6000));
