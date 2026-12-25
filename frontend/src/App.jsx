import { useEffect, useMemo, useState } from "react";
import { Brand, TeamLabel, Standings } from "./League.jsx";
import YahooImport from "./YahooImport.jsx";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

async function api(path, options = {}) {
  const token = localStorage.getItem("pickem_token");
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(`${API}${path}`, {
    ...options,
    headers,
  });

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(body.detail || `Error ${response.status}`);
  }

  return body;
}

function formatDate(value) {
  if (!value) return "Sin configurar";
  return new Date(value).toLocaleString();
}

function signedNumber(value) {
  if (value > 0) return `+${value}`;
  return `${value}`;
}

function Auth({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setWorking(true);
    setError("");

    try {
      const data = await api(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ name, pin }),
      });

      localStorage.setItem("pickem_token", data.token);
      localStorage.setItem("pickem_name", data.user.name);
      onAuth(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setWorking(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Brand login />
        <p className="muted">
          Elige el ganador de cada matchup. Tus picks quedan registrados con fecha y hora.
        </p>

        <div className="rules-mini">
          <strong>Reglas:</strong> acierto +10 · error -5 · sin pick 0
        </div>

        <form onSubmit={submit}>
          <label>
            Nombre
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Francisco"
              required
            />
          </label>

          <label>
            PIN
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              type="password"
              minLength={4}
              placeholder="Mínimo 4 caracteres"
              required
            />
          </label>

          {error && <div className="error">{error}</div>}

          <button className="primary" disabled={working}>
            {working
              ? "Procesando..."
              : mode === "login"
              ? "Entrar"
              : "Crear cuenta"}
          </button>
        </form>

        <button
          className="link-button"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
          }}
        >
          {mode === "login"
            ? "¿Primera vez? Crear cuenta"
            : "Ya tengo cuenta"}
        </button>
      </section>
    </main>
  );
}

function Scoreboard({ data }) {
  if (!data) return null;

  if (!data.week_complete) {
    return (
      <section className="panel scoreboard-panel">
        <div>
          <span className="eyebrow">PUNTAJE WEEK {data.week}</span>
          <h2>Resultados pendientes</h2>
          <p className="muted">
            El puntaje se publica cuando el administrador haya cargado los 7 ganadores.
            Resultados cargados: {data.results_entered}/{data.total_games}.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="panel scoreboard-panel">
      <div className="scoreboard-title">
        <div>
          <span className="eyebrow">PUNTAJE WEEK {data.week}</span>
          <h2>Resultado de la fecha</h2>
        </div>
        <div className="rules-badge">Acierto +10 · Error -5 · Sin pick {data.points_missing ?? "—"}</div>
      </div>

      <div className="table-wrap compact-table">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Jugador</th>
              <th>Aciertos</th>
              <th>Errores</th>
              <th>Sin pick</th>
              <th>Plata fecha</th>
              <th>Acumulado</th>
            </tr>
          </thead>
          <tbody>
            {data.players.map((p, index) => (
              <tr key={p.player}>
                <td>{index + 1}</td>
                <td><strong>{p.player}</strong></td>
                <td>{p.correct}</td>
                <td>{p.wrong}</td>
                <td>{p.missing}</td>
                <td className={p.week_points >= 0 ? "positive-score" : "negative-score"}>
                  <strong>{signedNumber(p.week_points)}</strong>
                </td>
                <td><strong>{signedNumber(p.cumulative_points)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const playoffRounds = { 15: "Cuartos", 16: "Semifinales", 17: "Final" };

function playoffPairs({ standings, games }, week, consolation = false, placement = false) {
  const seeds = [...standings].sort((a,b) => a.rank - b.rank);
  if (seeds.length !== 14 || seeds.some(t => t.g !== 14))
    throw new Error("Completa la temporada regular hasta la semana 14 para habilitar los playoffs.");
  if (new Set(seeds.map(t => [2*t.w+t.t, t.pf].join("/"))).size !== seeds.length)
    throw new Error("Hay un empate en récord y puntos. Verifica las posiciones oficiales.");
  if (consolation) seeds.splice(0,6);
  function winner(round, pair, loser = false) {
    const ids = pair.map(t => t.id);
    const game = games.find(g => g.w === round && ids.includes(g.ia) && ids.includes(g.ib));
    if (!game || ![1,2].includes(game.win))
      throw new Error("Primero guarda los resultados de " + playoffRounds[round] + ".");
    return pair.find(t => t.id === (game.win === (loser ? 2 : 1) ? game.ia : game.ib));
  }
  const quarters = [[seeds[3],seeds[4]], [seeds[2],seeds[5]]];
  if (placement) return [quarters.map(pair => winner(15, pair, true))];
  if (week === 15) return quarters;
  const semis = quarters.map((pair,i) => [seeds[i], winner(15, pair)]);
  const pairs = week === 16 ? semis : [semis.map(pair => winner(16, pair))];
  if (consolation) pairs.push((week === 16 ? quarters : semis).map(pair => winner(week-1, pair, true)));
  return pairs;
}

function playoffScore(value) {
  const s = (value || "").trim().replace(",", ".");
  if (!/^-?\d{1,4}(?:\.\d{1,2})?$/.test(s) || Math.abs(Number(s)) > 1000)
    throw new Error("Completa todos los puntajes con un máximo de dos decimales (entre −1000 y 1000).");
  return Math.round(Number(s) * 100);
}

// Use the same HTML transport as regular manual scores for the existing championship API.
function playoffBody(week, pairs, scores) {
  const league = "/f1/960962";
  function side({id, team}) {
    const label = team.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const points = (playoffScore(scores[id]) / 100).toFixed(2);
    return `<div class="Grid-u-6-13"><a class="F-link" href="${league}/${id}">${label}</a><div class="Fz-lg">${points}</div></div>`;
  }
  const rows = pairs.map(([a,b]) =>
    `<li class="Listitem" data-target="${league}/matchup?week=${week}&amp;mid1=${a.id}&amp;mid2=${b.id}">${side(a)}${side(b)}</li>`
  ).join("");
  return `<html><head><title>JABA LEAGUE | Playoffs · Carga manual</title>
    <link rel="canonical" href="https://football.fantasysports.yahoo.com${league}?module=matchups&amp;matchup_week=${week}"></head>
    <body><section>Week ${week} Matchups<span>Final results</span><p>Championship Bracket</p><ul>${rows}</ul></section></body></html>`;
}

function PlayoffResults(props) {
  const [bracket, selectBracket] = useState("championship");
  return <>
    <div className="admin-week-row" style={{flexWrap:"wrap"}}>
      {[["championship","Campeonato"],["placement","5.º puesto"],["consolation","Consolación"]].map(([key,title]) =>
        <button key={key} aria-pressed={bracket===key} className={bracket===key?"primary":""} onClick={() => selectBracket(key)}>{title}</button>
      )}
    </div>
    <PlayoffForm key={bracket} {...props} bracket={bracket} />
  </>;
}

function draftResults(pairs, values) {
  return pairs.map(([a,b]) => {
    if (!values?.[a.id]?.trim() || !values?.[b.id]?.trim())
      throw new Error("Completa los puntajes de esta ronda y las anteriores para calcular los cruces.");
    const sa = playoffScore(values[a.id]), sb = playoffScore(values[b.id]);
    if (sa === sb) throw new Error("El servidor debe resolver el desempate cara a cara antes de avanzar.");
    return { ia:a.id, ib:b.id, ta:a.team, tb:b.team, sa, sb, win:sa > sb ? 1 : 2 };
  });
}

function PlayoffForm({ adminKey, setAdminKey, bracket }) {
  const placement = bracket === "placement";
  const consolation = bracket === "consolation";
  const manual = placement || consolation;
  const rounds = placement ? {16:"5.º puesto"} : playoffRounds;
  const [data, setData] = useState(null);
  const [week, setWeek] = useState(placement ? 16 : 15);
  const draftKey = `jaba_2026_${bracket}_draft`;
  const [scores, setScores] = useState(() => {
    try { return manual ? JSON.parse(sessionStorage.getItem(draftKey)) || {} : {}; }
    catch { return {}; }
  });
  const draftOnly = manual && data && !Array.isArray(data[bracket]);
  useEffect(() => {
    if (manual) {
      try { sessionStorage.setItem(draftKey, JSON.stringify(scores)); }
      catch { setError("Este navegador no permite conservar el borrador al recargar."); }
    }
  }, [scores, manual, draftKey]);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [notice, setNotice] = useState("");
  async function refresh() {
    setBusy("Consultando el servidor…");
    setNotice("");
    setError("");
    try {
      const current = await api("/history/championship", {cache:"no-store"});
      if (manual) {
        current.titleGames = current.games;
        current.games = Array.isArray(current[bracket]) ? current[bracket] : [];
      }
      if (data && manual && !Array.isArray(current[bracket])) {
        setNotice("Consulta completada. El servidor aún no permite guardar esta ronda. El borrador sigue en esta pestaña.");
        return;
      }
      setPreview(null);
      if (draftOnly) setNotice("Guardado disponible. Revisa los puntajes y pulsa Previsualizar para confirmar la ronda.");
      setData(current);
      setWeek(placement ? 16 : [15,16,17].find(w => !current.games.some(g => g.w === w)) || 17);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { refresh(); }, []);

  const saved = data?.games.filter(g => g.w === week) || [];
  let pairs = [], blocked = "";
  if (data && !saved.length) {
    try {
      if (placement) pairs = playoffPairs({...data, games:data.titleGames}, 16, false, true);
      else if (draftOnly) {
        const draft = { ...data, games: [] };
        for (let w = 15; w < week; w++) {
          const previous = playoffPairs(draft, w, true);
          draft.games.push(...draftResults(previous, scores[w]).map(g => ({ ...g, w })));
        }
        pairs = playoffPairs(draft, week, true);
      } else pairs = playoffPairs(data, week, consolation);
    }
    catch (e) { blocked = e.message; }
  }

  async function submit(confirming) {
    if (busy || (!draftOnly && !adminKey) || !pairs.length || (confirming && !preview)) return;
    setNotice("");
    if (draftOnly) {
      setError("");
      try { setPreview({ games: draftResults(pairs, scores[week]) }); }
      catch (e) { setError(e.message); }
      return;
    }
    if (confirming && !window.confirm(`¿Guardar los resultados definitivos de ${rounds[week]}?`)) return;
    setError("");
    setBusy(confirming ? "Guardando resultados…" : "Validando marcadores…");
    try {
      const body = manual ? JSON.stringify(pairs.map(([a,b]) => ({
        ia:a.id, ib:b.id, sa:playoffScore(scores[week]?.[a.id]), sb:playoffScore(scores[week]?.[b.id])
      }))) : playoffBody(week, pairs, scores[week] || {});
      const headers = { "X-Admin-Key": adminKey, "Content-Type": manual ? "application/json" : "text/html" };
      if (confirming) headers["X-Import-Digest"] = preview.digest;
      const response = await api(`/admin/${bracket}/${week}/${confirming ? "confirm" : "preview"}`, {
        method: "POST", headers, body
      });
      if (response.week !== week || response.games?.length !== pairs.length ||
          !pairs.every(([a,b],i) => {
            const g = response.games[i];
            return g.ia === a.id && g.ib === b.id && [1,2].includes(g.win) &&
              g.sa === playoffScore(scores[week][a.id]) && g.sb === playoffScore(scores[week][b.id]);
          })) throw new Error("La respuesta no coincide con los cruces. Actualiza el cuadro.");
      if (response.already_imported || (confirming && response.saved)) {
        setBusy("Verificando los resultados guardados…");
        const check = await api("/history/championship", {cache:"no-store"});
        const stored = (manual ? check[bracket] : check.games)?.filter(g => g.w === week);
        if (stored?.length !== response.games.length || !response.games.every(g =>
          stored.some(r => r.ia === g.ia && r.ib === g.ib && r.sa === g.sa && r.sb === g.sb && r.win === g.win)
        )) throw new Error("No se pudo verificar el guardado. Consulta el servidor antes de volver a intentarlo.");
        if (manual) setScores(prev => ({ ...prev, [week]: {} }));
        try { localStorage.setItem("jaba_playoff_update",String(Date.now())); } catch { /* Vault also polls. */ }
        setData(manual ? {...check, titleGames:check.games, games:check[bracket]} : check);
        setPreview(null);
      } else if (!confirming && response.digest) {
        setPreview(response);
      } else throw new Error("No se pudo verificar la ronda. Actualiza el cuadro.");
    } catch (e) { setError(e.message); setPreview(null); }
    finally { setBusy(false); }
  }

  return (
    <section className="panel">
      <span className="eyebrow">JABA 2026 · Carga manual</span>
      <h2>{placement ? "Partido por el 5.º puesto · S16" : consolation ? "Consolación · 7.º al 12.º" : "Campeonato · Playoffs"}</h2>
      <p><a style={{color:"inherit"}} href="/vault.html#playoff" onClick={() => sessionStorage.setItem("jaba_vault_api", API)}>Ver Playoff Picture →</a></p>
      <div style={{display:"flex", gap:8, flexWrap:"wrap"}}>
        {(placement ? [16] : [15,16,17]).map(w => (
          <button key={w} disabled={busy} aria-pressed={week === w} className={week === w ? "primary" : ""}
            onClick={() => { setWeek(w); setNotice(""); setPreview(null); setError(""); }}>
            {rounds[w]} · S{w}{data?.games.some(g => g.w === w) ? " ✓" : ""}
          </button>
        ))}
      </div>
      <div className="admin-key-row">
        <input type="password" placeholder="ADMIN_KEY" aria-label="Clave de administrador" value={adminKey}
          disabled={busy} onChange={e => { setAdminKey(e.target.value); setPreview(null); setError(""); }} />
        <button disabled={busy} onClick={refresh}>Consultar servidor</button>
      </div>
      {draftOnly && <p role="status" className="muted"><strong>Borrador local · Sin publicar.</strong> Guardar está deshabilitado hasta que se actualice el servidor. Consultar servidor solo comprueba la disponibilidad. Conserva esta pestaña abierta.</p>}
      {blocked && <p className="muted">{blocked}</p>}
      {pairs.map((pair,i) => (
        <div key={week+"-"+i} style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:14,margin:"20px 0"}}>
          {consolation && week > 15 && <strong style={{gridColumn:"1 / -1"}}>
            {week === 16 ? (i === 2 ? "Por el 11.º puesto" : "Semifinal " + (i+1)) : (i ? "Por el 9.º puesto" : "Final por el 7.º puesto")}
          </strong>}
          {pair.map(t => (
            <label key={t.id}>
              <strong>#{t.rank} {t.n}</strong>
              <div className="muted small-text">{t.team}</div>
              <input inputMode="decimal" placeholder="0,00" disabled={busy} value={scores[week]?.[t.id] ?? ""}
                onChange={e => {
                  setScores({...scores, [week]: {...scores[week], [t.id]: e.target.value}});
                  setPreview(null);
                  setError("");
                }} />
            </label>
          ))}
        </div>
      ))}
      {error && <div role="alert" className="error">{error}</div>}
      {busy && <p role="status">{busy}</p>}
      {notice && <p role="status">{notice}</p>}
      {(saved.length > 0 || preview) && (
        <div className={draftOnly ? "muted" : "success"} role="status">
          <strong>{saved.length ? "Ronda guardada" : draftOnly ? "Vista previa local · Sin publicar" : "Vista previa · Pendiente de confirmación"}</strong>
          {(saved.length ? saved : preview.games).map(g => (
            <p key={g.ia}>{g.ta} {(g.sa/100).toFixed(2)} – {(g.sb/100).toFixed(2)} {g.tb}
              <br />Ganador · <strong>{g.win === 1 ? g.ta : g.tb}</strong></p>
          ))}
        </div>
      )}
      {pairs.length > 0 && <>
        <p className="muted">{placement ? "Los perdedores de cuartos juegan por el 5.º y el 6.º puesto. El resultado se carga por separado de las semifinales." : draftOnly ? "Los ganadores provisionales determinan los cruces de la siguiente ronda." : !adminKey ? "Introduce la clave de administrador." : preview
          ? "Comprueba los ganadores. Una vez guardada, la ronda no se puede sobrescribir."
          : "Introduce los resultados definitivos de todos los cruces de esta ronda."}</p>
        {draftOnly && preview ? <button disabled>Guardar en la liga · No disponible</button> : <button className="primary" disabled={busy || (!draftOnly && !adminKey)} onClick={() => submit(Boolean(preview))}>
          {draftOnly ? "Previsualizar borrador · " : preview ? "Confirmar y guardar " : "Previsualizar "}{rounds[week].toLowerCase()}
        </button>}
      </>}
    </section>
  );
}

function AdminView({ onBack, initialWeek = 1 }) {
  const [playoffs, setPlayoffs] = useState(false);
  const [adminKey, setAdminKey] = useState(
    sessionStorage.getItem("pickem_admin_key") || ""
  );
  const [week, setWeek] = useState(initialWeek);
  const [rows, setRows] = useState([]);
  const [history, setHistory] = useState([]);
  const [results, setResults] = useState(null);
  const [scoreboard, setScoreboard] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    setError("");
    setMessage("");

    try {
      sessionStorage.setItem("pickem_admin_key", adminKey);
      const headers = { "X-Admin-Key": adminKey };

      const [current, changes, resultData] = await Promise.all([
        api(`/admin/weeks/${week}/picks`, { headers }),
        api(`/admin/weeks/${week}/history`, { headers }),
        api(`/admin/weeks/${week}/results`, { headers }),
      ]);

      setRows(current);
      setHistory(changes);
      setResults(resultData);

      try {
        setScoreboard(await api(`/weeks/${week}/leaderboard`));
      } catch {
        setScoreboard(null);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  async function setWinner(matchupId, choice) {
    setError("");
    setMessage("");

    try {
      const headers = { "X-Admin-Key": adminKey };

      await api(`/admin/matchups/${matchupId}/result`, {
        method: "PUT",
        headers,
        body: JSON.stringify({ winner_choice: choice }),
      });

      setMessage("Ganador actualizado.");
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  function changeWeek(nextWeek) {
    setWeek(nextWeek);
    setRows([]);
    setHistory([]);
    setResults(null);
    setScoreboard(null);
    setMessage("");
    setError("");
  }

  return (
    <main className="page">
      <div className="topbar">
        <div>
          <h1>Administrador</h1>
          <p className="muted">Picks, cierres y resultados</p>
        </div>
        <button onClick={onBack}>Volver</button>
      </div>

      <div className="admin-week-row">
        <button className={!playoffs ? "primary" : ""} onClick={() => setPlayoffs(false)}>Temporada regular</button>
        <button className={playoffs ? "primary" : ""} onClick={() => setPlayoffs(true)}>Playoffs</button>
      </div>
      {playoffs ? <PlayoffResults adminKey={adminKey} setAdminKey={setAdminKey} /> : <>
      <section className="panel">
        <div className="admin-week-row">
          <button
            disabled={week <= 1}
            onClick={() => changeWeek(Math.max(1, week - 1))}
          >
            ←
          </button>
          <strong>Week {week}</strong>
          <button
            disabled={week >= 14}
            onClick={() => changeWeek(Math.min(14, week + 1))}
          >
            →
          </button>
        </div>

        <div className="admin-key-row">
          <input
            value={adminKey}
            onChange={(e) => setAdminKey(e.target.value)}
            placeholder="ADMIN_KEY"
            type="password"
          />
          <button className="primary" onClick={load}>
            Cargar administración
          </button>
        </div>

        {error && <div className="error">{error}</div>}
        {message && <div className="success">{message}</div>}
      </section>

      {results && <YahooImport matchups={results.matchups} key={week + ":" + adminKey} api={api} week={week} adminKey={adminKey} onApplied={load} />}
      {results && (
        <section className="panel admin-results-panel">
          <div className="scoreboard-title">
            <div>
              <span className="eyebrow">WEEK {week}</span>
              <h2>Cargar ganadores</h2>
            </div>
            <div className={results.week_complete ? "complete-badge" : "pending-badge"}>
              {results.results_entered}/{results.total_games} resultados
            </div>
          </div>

          <p className="deadline-line">
            🔒 Cierre automático de picks: <strong>{formatDate(results.lock_at)}</strong>
          </p>

          <div className="admin-result-list">
            {results.matchups.map((m) => (
              <div className="admin-result-row" key={m.id}>
                <button
                  className={`result-choice ${m.winner_choice === "A" ? "winner-selected" : ""}`}
                  onClick={() => setWinner(m.id, "A")}
                >
                  <TeamLabel team={m.team_a} />
                </button>

                <span>vs</span>

                <button
                  className={`result-choice ${m.winner_choice === "B" ? "winner-selected" : ""}`}
                  onClick={() => setWinner(m.id, "B")}
                >
                  <TeamLabel team={m.team_b} />
                </button>
              </div>
            ))}
          </div>

          <p className="muted small-text">
            Cuando hayas marcado los 7 ganadores, el puntaje de la fecha se publica automáticamente.
          </p>
        </section>
      )}

      {scoreboard?.week_complete && <Scoreboard data={scoreboard} />}

      {rows.length > 0 && (
        <section className="panel">
          <h2>Picks actuales</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Jugador</th>
                  <th>Matchup</th>
                  <th>Pick</th>
                  <th>Última modificación</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={`${r.player}-${r.matchup_id}-${i}`}>
                    <td>{r.player}</td>
                    <td>{r.matchup}</td>
                    <td>{r.pick || "—"}</td>
                    <td>
                      {r.updated_at
                        ? new Date(r.updated_at).toLocaleString()
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>Historial de cambios</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Jugador</th>
                  <th>Matchup</th>
                  <th>Selección</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h, i) => (
                  <tr key={`${h.player}-${h.matchup_id}-${h.changed_at}-${i}`}>
                    <td>{new Date(h.changed_at).toLocaleString()}</td>
                    <td>{h.player}</td>
                    <td>{h.matchup}</td>
                    <td>{h.pick}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      </>}
    </main>
  );
}

function Picks({ user, onLogout }) {
  const [week, setWeek] = useState(1);
  const [matchups, setMatchups] = useState([]);
  const [scoreboard, setScoreboard] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [adminMode, setAdminMode] = useState(false);
  const [tab, setTab] = useState("picks");

  async function loadWeek() {
    setError("");

    try {
      const [matchupData, scoreData] = await Promise.all([
        api(`/weeks/${week}/matchups`),
        api(`/weeks/${week}/leaderboard`),
      ]);

      setMatchups(matchupData);
      setScoreboard(scoreData);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadWeek();
  }, [week]);

  async function choose(matchupId, choice) {
    setMessage("");
    setError("");

    try {
      const saved = await api(`/picks/${matchupId}`, {
        method: "PUT",
        body: JSON.stringify({ choice }),
      });

      setMatchups((old) =>
        old.map((m) =>
          m.id === matchupId ? { ...m, my_pick: choice } : m
        )
      );

      setMessage(`Guardado: ${saved.team}`);
    } catch (err) {
      setError(err.message);
    }
  }

  const picksDone = useMemo(
    () => matchups.filter((m) => m.my_pick).length,
    [matchups]
  );

  const lockAt = matchups.length ? matchups[0].starts_at : null;
  const locked = matchups.length ? matchups[0].locked : false;
  const weekComplete = matchups.length ? matchups[0].week_complete : false;

  function choiceClass(m, choice) {
    const selected = m.my_pick === choice;
    if (!selected) return "team-choice";

    if (weekComplete && m.winner_choice) {
      return `team-choice selected ${
        m.winner_choice === choice ? "correct-pick" : "wrong-pick"
      }`;
    }

    return "team-choice selected";
  }

  if (adminMode) {
    return (
      <AdminView
        initialWeek={week}
        onBack={() => {
          setAdminMode(false);
          loadWeek();
        }}
      />
    );
  }

  return (
    <main className="page">
      <div className="topbar">
        <div>
          <Brand />
          <p className="muted">
            Hola, <strong>{user?.name || localStorage.getItem("pickem_name")}</strong>
          </p>
        </div>

        <div className="top-actions">
          <button onClick={() => setAdminMode(true)}>Admin</button>
          <button onClick={onLogout}>Salir</button>
        </div>
      </div>

      <nav className="league-nav" aria-label="Secciones de la liga">
        <button onClick={() => {sessionStorage.setItem("jaba_vault_api", API); window.location.assign("/vault.html");}}>JABA Vault</button>
        {[["picks","Pick'em"],["ranking","Ranking Pick'em"],["rivalries","Rivalidades"],["history","Historial"],["fame","Hall of Fame"]].map(([key,label]) => (
          <button key={key} className={tab === key ? "active" : ""} aria-pressed={tab === key} onClick={() => {const vaultPages = {rivalries:"rivalidades", history:"temporadas", fame:"hall"}; if (vaultPages[key]) {sessionStorage.setItem("jaba_vault_api",API);window.location.assign("/vault.html#" + vaultPages[key]);} else setTab(key);}}>{label}</button>
        ))}
      </nav>
      {tab === "ranking" && <><Standings api={api} /><Scoreboard data={scoreboard} /></>}
      {tab === "picks" && <>
      <section className="panel summary">
        <div>
          <span className="eyebrow">WEEK {week}</span>
          <h2>Tus predicciones</h2>
          <p className="deadline-summary">
            {locked ? "🔒 Picks cerrados" : "⏳ Cierra"}:{" "}
            <strong>{formatDate(lockAt)}</strong>
          </p>
          <p className="rules-line">Acierto +10 · Error -5 · Sin pick 0</p>
        </div>

        <div className="week-navigation">
          <button
            className="week-arrow"
            disabled={week <= 1}
            onClick={() => {
              setMessage("");
              setWeek((w) => Math.max(1, w - 1));
            }}
          >
            ←
          </button>

          <strong>Week {week}</strong>

          <button
            className="week-arrow"
            disabled={week >= 14}
            onClick={() => {
              setMessage("");
              setWeek((w) => Math.min(14, w + 1));
            }}
          >
            →
          </button>
        </div>

        <div className="counter">{picksDone}/{matchups.length}</div>
      </section>

      {message && <div className="success">{message}</div>}
      {error && <div className="error">{error}</div>}

      <section className="matchup-list">
        {matchups.map((m, index) => (
          <article
            className={`matchup-card ${m.locked ? "locked" : ""}`}
            key={m.id}
          >
            <div className="matchup-meta">
              <span>Matchup #{index + 1}</span>
              <span>{m.locked ? "🔒 Cerrado" : "Abierto"}</span>
            </div>

            <div className="choices">
              <button
                className={choiceClass(m, "A")}
                disabled={m.locked}
                onClick={() => choose(m.id, "A")}
              >
                <TeamLabel team={m.team_a} />
              </button>

              <span className="vs">VS</span>

              <button
                className={choiceClass(m, "B")}
                disabled={m.locked}
                onClick={() => choose(m.id, "B")}
              >
                <TeamLabel team={m.team_b} />
              </button>
            </div>

            {weekComplete && m.winner_choice && (
              <p className="winner-line">
                Ganador:{" "}
                <strong>
                  {m.winner_choice === "A" ? m.team_a : m.team_b}
                </strong>
              </p>
            )}
          </article>
        ))}
      </section>

      <Scoreboard data={scoreboard} />
      </>}
      <footer className="league-footer">JABA FANTASY · EST. 2017 · EVERY GAME COUNTS</footer>
    </main>
  );
}

export default function App() {
  const [user, setUser] = useState(
    localStorage.getItem("pickem_token")
      ? { name: localStorage.getItem("pickem_name") }
      : null
  );

  function logout() {
    localStorage.removeItem("pickem_token");
    localStorage.removeItem("pickem_name");
    setUser(null);
  }

  if (!user) return <Auth onAuth={setUser} />;

  return <Picks user={user} onLogout={logout} />;
}
