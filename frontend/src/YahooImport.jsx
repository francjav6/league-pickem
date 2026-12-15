import { useState } from 'react';

function parseScore(value) {
  const score = value.trim();
  return /^-?[0-9]{1,4}(?:[.,][0-9]{1,2})?$/.test(score)
    ? Number(score.replace(',', '.'))
    : null;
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

  function manualBody() {
    return JSON.stringify(matchups.map(({ id, team_a, team_b }) => {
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
    }));
  }

  async function run(confirm = false) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!manual && (!file || file.size > 5 * 1024 * 1024)) {
        throw new Error('Selecciona un HTML de hasta 5 MiB.');
      }
      const headers = {
        'Content-Type': manual ? 'application/json' : 'text/html; charset=utf-8',
        'X-Admin-Key': adminKey
      };
      if (confirm) headers['X-Import-Digest'] = preview.digest;
      const path = '/admin/weeks/' + week + '/yahoo/' + (confirm ? 'confirm' : 'preview');
      const data = await api(path, {
        method: 'POST', headers, body: manual ? manualBody() : await file.text()
      });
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
