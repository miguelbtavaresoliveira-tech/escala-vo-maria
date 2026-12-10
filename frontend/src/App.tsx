import { useState } from "react";
import { gerarEscala } from "./api";
import { baixarCsv, formatarData } from "./csv";
import { ConfigTurno, Escala, Periodo } from "./types";

const hoje = () => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
};

const TURNOS_PADRAO: ConfigTurno[] = [
  { nome: "Manhã", inicio: "08:00", fim: "14:00" },
  { nome: "Tarde", inicio: "14:00", fim: "20:00" },
];

export default function App() {
  const [nomes, setNomes] = useState<string[]>([]);
  const [novoNome, setNovoNome] = useState("");
  const [porTurno, setPorTurno] = useState(1);
  const [turnos, setTurnos] = useState<ConfigTurno[]>(TURNOS_PADRAO);
  const [periodo, setPeriodo] = useState<Periodo>("semanal");
  const [data, setData] = useState(hoje());
  const [escala, setEscala] = useState<Escala | null>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  function adicionar() {
    const nome = novoNome.trim();
    if (!nome) return;
    if (nomes.some((n) => n.toLowerCase() === nome.toLowerCase())) {
      setErro(`${nome} já está na lista.`);
      return;
    }
    setErro("");
    setNomes([...nomes, nome]);
    setNovoNome("");
  }

  function mudarTurno(i: number, campo: keyof ConfigTurno, valor: string) {
    setTurnos(turnos.map((t, idx) => (idx === i ? { ...t, [campo]: valor } : t)));
  }

  async function gerar() {
    setErro("");
    setCarregando(true);
    try {
      setEscala(await gerarEscala({ participantes: nomes, porTurno, periodo, referencia: data, turnos }));
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setCarregando(false);
    }
  }

  const vazios = escala && escala.periodo === "mensal" ? new Date(escala.inicio + "T00:00:00").getDay() : 0;

  return (
    <main>
      <header className="topo">
        <h1>Escala da vó Maria</h1>
        <p>Cadastre quem pode ajudar, ajuste os horários e sorteie a semana ou o mês de uma vez.</p>
      </header>

      <section className="painel formulario">
        <div className="campo">
          <label htmlFor="nome">Participantes ({nomes.length})</label>
          <div className="linha">
            <input
              id="nome"
              value={novoNome}
              placeholder="Nome da pessoa"
              onChange={(e) => setNovoNome(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && adicionar()}
            />
            <button type="button" className="secundario" onClick={adicionar}>
              Adicionar
            </button>
          </div>
          {nomes.length === 0 ? (
            <p className="dica">Adicione pelo menos uma pessoa para começar.</p>
          ) : (
            <ul className="chips">
              {nomes.map((n) => (
                <li key={n}>
                  {n}
                  <button
                    type="button"
                    aria-label={`Remover ${n}`}
                    onClick={() => setNomes(nomes.filter((x) => x !== n))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <fieldset className="campo turnos">
          <legend>Períodos do dia</legend>
          {turnos.map((t, i) => (
            <div className="turno" key={i}>
              <input
                aria-label={`Nome do período ${i + 1}`}
                value={t.nome}
                maxLength={30}
                onChange={(e) => mudarTurno(i, "nome", e.target.value)}
              />
              <label className="hora">
                Das
                <input type="time" value={t.inicio} onChange={(e) => mudarTurno(i, "inicio", e.target.value)} />
              </label>
              <label className="hora">
                às
                <input type="time" value={t.fim} onChange={(e) => mudarTurno(i, "fim", e.target.value)} />
              </label>
            </div>
          ))}
        </fieldset>

        <div className="grade">
          <div className="campo">
            <label htmlFor="porturno">Pessoas por período</label>
            <input
              id="porturno"
              type="number"
              min={1}
              value={porTurno}
              onChange={(e) => setPorTurno(Number(e.target.value))}
            />
          </div>

          <div className="campo">
            <label htmlFor="data">
              {periodo === "semanal" ? "Qualquer dia da semana" : "Qualquer dia do mês"}
            </label>
            <input id="data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
        </div>

        <div className="campo">
          <span className="rotulo">Escala</span>
          <div className="alternar" role="radiogroup" aria-label="Escala">
            {(["semanal", "mensal"] as Periodo[]).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={periodo === p}
                className={periodo === p ? "ativo" : ""}
                onClick={() => setPeriodo(p)}
              >
                {p === "semanal" ? "Semana" : "Mês"}
              </button>
            ))}
          </div>
        </div>

        {erro && <p className="erro" role="alert">{erro}</p>}

        <button type="button" className="gerar" onClick={gerar} disabled={carregando || nomes.length === 0}>
          {carregando ? "Sorteando…" : "Gerar escala"}
        </button>
      </section>

      {escala && (
        <section className="resultado">
          <div className="resultado-topo">
            <h2>
              Escala {escala.periodo} · {formatarData(escala.inicio)} a {formatarData(escala.fim)}
            </h2>
            <div className="linha">
              <button type="button" className="secundario" onClick={() => baixarCsv(escala)}>
                Baixar CSV
              </button>
              <button type="button" className="secundario" onClick={() => window.print()}>
                Imprimir
              </button>
            </div>
          </div>

          <div className="calendario">
            {Array.from({ length: vazios }).map((_, i) => (
              <div key={`v${i}`} className="vazio" aria-hidden="true" />
            ))}
            {escala.dias.map((dia) => (
              <article key={dia.data} className="dia">
                <header>
                  <strong>{dia.data.slice(8)}</strong>
                  <span>{dia.diaSemana}</span>
                </header>
                {dia.turnos.map((t, i) => (
                  <div className="bloco" key={i}>
                    <small>
                      {t.nome} · {t.inicio}–{t.fim}
                    </small>
                    <ul>
                      {t.pessoas.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </article>
            ))}
          </div>

          <div className="painel totais">
            <h3>Quantos períodos cada um cuida</h3>
            <ul>
              {Object.entries(escala.totais).map(([nome, total]) => (
                <li key={nome}>
                  <span>{nome}</span>
                  <b>{total}</b>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}
