import { useState } from 'react';

function parseScore(value) {
  const score = value.trim();
  return /^-?[0-9]{1,4}(?:[.,][0-9]{1,2})?$/.test(score)
    ? Number(score.replace(',', '.'))
    : null;
}

// Compatibility for deployments that only accept the HTML import format.
const yahooTeams = new Map([
  ["la mike alstott", 1],
  ["0 al te", 2],
  ["delfincitos", 3],
  ["felipe's first-rate team", 4],
  ["fenicios s.a", 5],
  ["glory warpigs (col)", 6],
  ["green badgers", 7],
  ["hasbu nation", 8],
  ["venezuelan democracy", 9],
  ["ex ol's syndicate", 10],
  ["geriatricos", 12],
  ["uai urquizers", 13],
  ["j19", 14],
  ["los yaguaretés", 16],
]);

function manualHtml(rows, week) {
  const league = '/f1/960962';
  function side(name, score) {
    const key = name.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/’/g, "'").toLowerCase();
    const id = yahooTeams.get(key);
    if (!id) throw new Error('Equipo sin identificar: ' + name);
    const label = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return {
      id,
      html: `<div class="Grid-u-6-13"><a class="F-link" href="${league}/${id}">${label}</a>
             <div class="Fz-lg">${parseScore(score).toFixed(2)}</div></div>`
    };
  }
  const games = rows.map(row => {
    const a = side(row.team_a, row.score_a);
    const b = side(row.team_b, row.score_b);
    return `<li class="Listitem" data-target="${league}/matchup?week=${week}&amp;mid1=${a.id}&amp;mid2=${b.id}">${a.html}${b.html}</li>`;
  });
  return `<html><head><title>JABA LEAGUE | Carga manual</title>
    <link rel="canonical" href="https://football.fantasysports.yahoo.com${league}?matchup_week=${week}&amp;module=matchups">
    </head><body><section>Week ${week} Matchups<span>Final results</span>
    <ul>${games.join('')}</ul></section></body></html>`;
}

export default function YahooImport({ api, week, adminKey, matchups, onApplied }) {
  const [manual, setManual] = useState(false);
  const [scores, setScores] = useState({});
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function resetPreview() {
    setPreview(null);
    setNotice('');
    setError('');
  }

  function editScore(id, side, value) {
    setScores(current => ({
      ...current,
      [id]: { ...current[id], [side]: value }
    }));
    resetPreview();
  }

  function manualRows() {
    return matchups.map(({ id, team_a, team_b }) => {
      const { a = '', b = '' } = scores[id] || {};
      const left = parseScore(a);
      const right = parseScore(b);
      if (left === null || right === null) {
        throw new Error('Revisa los puntos de ' + team_a + ' y ' + team_b + '. Usa hasta dos decimales.');
      }
      if (left === right) {
        throw new Error('Empate entre ' + team_a + ' y ' + team_b + '. Pick’em requiere un ganador.');
      }
      return { team_a, team_b, score_a: a, score_b: b };
    });
  }

  async function run(confirm = false) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!manual && (!file || file.size > 5 * 1024 * 1024)) {
        throw new Error('Selecciona un HTML de hasta 5 MiB.');
      }
      const headers = { 'X-Admin-Key': adminKey };
      if (confirm) headers['X-Import-Digest'] = preview.digest;
      const path = '/admin/weeks/' + week + '/yahoo/' + (confirm ? 'confirm' : 'preview');
      const send = (body, type) => api(path, {
        method: 'POST', headers: { ...headers, 'Content-Type': type }, body
      });
      const htmlType = 'text/html; charset=utf-8';
      let data;
      if (!manual) {
        data = await send(await file.text(), htmlType);
      } else {
        const rows = manualRows();
        let legacy = confirm && preview.legacy;
        if (!legacy) {
          try {
            data = await send(JSON.stringify(rows), 'application/json');
          } catch (error) {
            if (error.message !== 'No se encuentra la URL canónica de Yahoo.') throw error;
            legacy = true;
          }
        }
        if (legacy) {
          data = await send(manualHtml(rows, week), htmlType);
          data.legacy = true;
        }
      }
      setPreview(data);
      if (confirm) {
        setNotice(data.already_imported ? 'Esta fecha ya estaba importada.' : 'Fecha publicada. Liquidación y JABA Vault actualizados.');
        await onApplied();
      }
    } catch (e) {
      setError(e.message);
      if (!confirm) setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel">
    <span className="eyebrow">WEEK {week}</span>
    <h2>Cargar resultados y puntajes</h2>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {[false, true].map(mode => (
        <button key={String(mode)} type="button" aria-pressed={manual === mode}
          className={manual === mode ? 'primary' : ''} disabled={busy}
          onClick={() => { setManual(mode); resetPreview(); }}>
          {mode ? 'Carga manual' : 'HTML de Yahoo'}
        </button>
      ))}
    </div>
    <div hidden={manual}>
      <p className="muted">Selecciona el HTML con los resultados finales de Yahoo.</p>
      <input type="file" accept=".html,.htm,text/html" disabled={busy}
        onChange={e => { setFile(e.target.files?.[0] || null); resetPreview(); }} />
    </div>
    {manual && <>
      <p className="muted">Ingresa los puntos finales de cada equipo. Puedes usar coma o punto decimal. El marcador determina el ganador.</p>
      {matchups.map(m => {
        const a = parseScore(scores[m.id]?.a ?? '');
        const b = parseScore(scores[m.id]?.b ?? '');
        return <div key={m.id} style={{ marginBottom: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, alignItems: 'end' }}>
            {['a', 'b'].map(side => (
              <label key={side} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                {m['team_' + side]}
                <input inputMode="decimal" placeholder="0,00" disabled={busy}
                  value={scores[m.id]?.[side] ?? ''}
                  onChange={e => editScore(m.id, side, e.target.value)} />
              </label>
            ))}
          </div>
          {a !== null && b !== null && <small aria-live="polite">
            {a === b ? 'Empate: revisa el marcador' : 'Ganador: ' + (a > b ? m.team_a : m.team_b)}
          </small>}
        </div>;
      })}
    </>}
    <button className="primary" disabled={busy || !adminKey || (manual ? matchups.length !== 7 : !file)}
      onClick={() => run(false)}>Previsualizar jornada</button>
    {error&&<div className="error" role="alert">{error}</div>}{notice&&<div className="success" role="status">{notice}</div>}
    {preview&&<><h3>Marcadores finales · {preview.matchups.length} partidos</h3><div className="table-wrap"><table><thead><tr><th>Equipo A</th><th>Marcador</th><th>Equipo B</th><th>Ganador</th></tr></thead><tbody>{preview.matchups.map(m=><tr key={m.id}><td>{m.team_a}</td><td>{m.score_a} – {m.score_b}</td><td>{m.team_b}</td><td>{m.winner_choice==='A'?m.team_a:m.team_b}</td></tr>)}</tbody></table></div>
      <h3>Liquidación prevista</h3><p>Acierto {preview.points_correct} · Error {preview.points_incorrect} · Sin pick {preview.points_missing}</p><div className="table-wrap"><table><thead><tr><th>Jugador</th><th>Aciertos</th><th>Errores</th><th>Sin pick</th><th>Plata fecha</th><th>Acumulado</th></tr></thead><tbody>{preview.players.map(p=><tr key={p.player}><td>{p.player}</td><td>{p.correct}</td><td>{p.wrong}</td><td>{p.missing}</td><td>{p.week_points}</td><td>{p.cumulative_points}</td></tr>)}</tbody></table></div>
      <button className="primary" disabled={busy||preview.saved} onClick={()=>run(true)}>{preview.saved?'Fecha guardada':'Confirmar y publicar fecha'}</button></>}
  </section>
}
