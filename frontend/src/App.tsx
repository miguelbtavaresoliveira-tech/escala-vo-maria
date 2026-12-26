import { useEffect, useRef, useState } from "react";
import { atualizarParticipante, carregarParticipantes, criarParticipante, gerarEscala, removerParticipante } from "./api";
import EditorParticipante from "./EditorParticipante";
import { baixarCsv, formatarData } from "./csv";
import { ConfigTurno, Confirmacao, Escala, Opcao, Participante, Periodo } from "./types";

const hoje = () => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
};

type Modelo = "6" | "8" | "12" | "24" | "personalizado";
const MODELOS: { valor: Modelo; rotulo: string }[] = [
  { valor: "12", rotulo: "12 horas" },
  { valor: "8", rotulo: "8 horas" },
  { valor: "6", rotulo: "6 horas" },
  { valor: "24", rotulo: "24 horas" },
  { valor: "personalizado", rotulo: "Personalizado" },
];
const MAX_TURNOS = 6;

const paraMin = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return a * 60 + b;
};
const paraHora = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const duracaoHoras = (t: ConfigTurno) => ((paraMin(t.fim) - paraMin(t.inicio) + 1440) % 1440 || 1440) / 60;
const fmtHoras = (h: number) => `${String(h).replace(".", ",")}h`;

function nomeDoTurno(qtd: number, inicioMin: number): string {
  const h = Math.floor(inicioMin / 60);
  if (qtd === 1) return "Plantão 24h";
  if (qtd === 2) return h >= 5 && h < 17 ? "Dia" : "Noite";
  if (h < 5) return "Madrugada";
  if (h < 12) return "Manhã";
  if (h < 18) return "Tarde";
  return "Noite";
}

/** Divide as 24 horas em plantões do mesmo tamanho, começando no horário escolhido. */
function montarTurnos(horas: number, inicio: string): ConfigTurno[] {
  const qtd = 24 / horas;
  const base = paraMin(inicio);
  return Array.from({ length: qtd }, (_, i) => {
    const ini = (base + i * horas * 60) % 1440;
    return { nome: nomeDoTurno(qtd, ini), inicio: paraHora(ini), fim: paraHora((ini + horas * 60) % 1440) };
  });
}

const ORDEM_DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const NOME_CURTO: Record<string, string> = {
  dom: "dom", seg: "seg", ter: "ter", qua: "qua", qui: "qui", sex: "sex", sab: "sáb",
};

function resumirDias(dias: string[]): string {
  if (dias.length === 7) return "todos os dias";
  const ordenados = ORDEM_DIAS.filter((d) => dias.includes(d));
  const idx = ordenados.map((d) => ORDEM_DIAS.indexOf(d));
  const seguidos = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (seguidos && ordenados.length >= 3) {
    return `${NOME_CURTO[ordenados[0]]} a ${NOME_CURTO[ordenados[ordenados.length - 1]]}`;
  }
  return ordenados.map((d) => NOME_CURTO[d]).join(", ");
}

function resumirDisponibilidade(p: Participante): string {
  if (p.disponibilidade === "sempre") return "Qualquer horário";
  return p.disponibilidade
    .map((j) => {
      const diaTodo = j.das === "00:00" && (j.ate === "24:00" || j.ate === "00:00");
      return `${resumirDias(j.dias)} ${diaTodo ? "o dia todo" : `${j.das}–${j.ate === "24:00" ? "00:00" : j.ate}`}`;
    })
    .join(" · ");
}

export default function App() {
  const [participantes, setParticipantes] = useState<Participante[]>([]);
  const [fora, setFora] = useState<Set<number>>(new Set());
  const [editando, setEditando] = useState<Participante | "novo" | null>(null);
  const [erroLista, setErroLista] = useState("");
  const [carregandoLista, setCarregandoLista] = useState(true);

  const [modelo, setModelo] = useState<Modelo>("12");
  const [comeca, setComeca] = useState("07:00");
  const [turnos, setTurnos] = useState<ConfigTurno[]>(montarTurnos(12, "07:00"));

  const [porTurno, setPorTurno] = useState(1);
  const [periodo, setPeriodo] = useState<Periodo>("semanal");
  const [data, setData] = useState(hoje());
  const [escala, setEscala] = useState<Escala | null>(null);
  const [confirmacao, setConfirmacao] = useState<Confirmacao | null>(null);
  const painelConfirmacao = useRef<HTMLElement>(null);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function recarregar() {
    setCarregandoLista(true);
    setErroLista("");
    try {
      setParticipantes(await carregarParticipantes());
    } catch (e) {
      setErroLista((e as Error).message);
    } finally {
      setCarregandoLista(false);
    }
  }

  useEffect(() => {
    recarregar();
  }, []);

  const escolhidos = participantes.filter((p) => !fora.has(p.id!));

  function alternarPessoa(id: number) {
    const novo = new Set(fora);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    setFora(novo);
  }

  async function salvarParticipante(p: Participante) {
    if (editando && editando !== "novo") {
      const salvo = await atualizarParticipante(editando.id!, p);
      setParticipantes(participantes.map((x) => (x.id === salvo.id ? salvo : x)));
    } else {
      const salvo = await criarParticipante(p);
      setParticipantes([...participantes, salvo]);
    }
    setEditando(null);
  }

  async function remover(p: Participante) {
    if (!window.confirm(`Remover ${p.nome} da lista? Isso vale para todos que usam o site.`)) return;
    setErroLista("");
    try {
      await removerParticipante(p.id!);
      setParticipantes(participantes.filter((x) => x.id !== p.id));
    } catch (e) {
      setErroLista((e as Error).message);
    }
  }

  function escolherModelo(m: Modelo) {
    setModelo(m);
    if (m !== "personalizado") setTurnos(montarTurnos(Number(m), comeca));
  }

  function mudarComeco(valor: string) {
    setComeca(valor);
    if (modelo !== "personalizado" && valor) setTurnos(montarTurnos(Number(modelo), valor));
  }

  function mudarTurno(i: number, campo: keyof ConfigTurno, valor: string) {
    setModelo("personalizado");
    setTurnos(turnos.map((t, idx) => (idx === i ? { ...t, [campo]: valor } : t)));
  }

  function adicionarTurno() {
    const ultimo = turnos[turnos.length - 1];
    const inicio = ultimo ? ultimo.fim : comeca;
    setModelo("personalizado");
    setTurnos([...turnos, { nome: `Plantão ${turnos.length + 1}`, inicio, fim: paraHora(paraMin(inicio) + 6 * 60) }]);
  }

  const totalHoras = turnos.reduce((s, t) => s + duracaoHoras(t), 0);

  const precisamDeAjuda = escolhidos.filter((p) => p.podeLocomover === false);

  useEffect(() => {
    if (confirmacao) painelConfirmacao.current?.focus();
  }, [confirmacao]);

  function escolherOpcao(o: Opcao) {
    if (o.ajuste?.porTurno) setPorTurno(o.ajuste.porTurno);
    if (o.ajuste?.turnos) {
      setTurnos(o.ajuste.turnos);
      setComeca(o.ajuste.turnos[0].inicio);
      setModelo("24");
    }
    setEscala(o.escala);
    setConfirmacao(null);
  }

  async function gerar() {
    setErro("");
    setConfirmacao(null);
    setCarregando(true);
    try {
      const r = await gerarEscala({ participantes: escolhidos, porTurno, periodo, referencia: data, turnos });
      if ("confirmacao" in r) {
        setEscala(null);
        setConfirmacao(r.confirmacao);
      } else {
        setEscala(r);
      }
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
        <p>
          Escolha quem entra nesta escala, o tipo de plantão e sorteie a semana ou o mês. Cada pessoa só
          é colocada nos horários em que pode, descansa pelo menos 24 horas e não vai em dias seguidos.
        </p>
      </header>

      <section className="painel formulario">
        <fieldset className="campo">
          <legend>
            Participantes ({escolhidos.length} de {participantes.length} nesta escala)
          </legend>
          {erroLista && <p className="erro" role="alert">{erroLista}</p>}
          {carregandoLista ? (
            <p className="dica">Carregando… (se o servidor estava dormindo, pode levar alguns segundos)</p>
          ) : participantes.length === 0 ? (
            !erroLista && <p className="dica">Ninguém cadastrado ainda. Clique em “Adicionar pessoa”.</p>
          ) : (
            <ul className="pessoas">
              {participantes.map((p) => (
                <li key={p.id}>
                  <label>
                    <input type="checkbox" checked={!fora.has(p.id!)} onChange={() => alternarPessoa(p.id!)} />
                    <span className="pessoa-nome">{p.nome}</span>
                    <span className="pessoa-disp">
                      {resumirDisponibilidade(p)}
                      {p.ausencias.length > 0 && ` · fora em ${p.ausencias.map(formatarData).join(", ")}`}
                    </span>
                    {p.podeLocomover === false && (
                      <span className="pessoa-ajuda">Não consegue locomover: só entra em dupla com quem consiga</span>
                    )}
                    {p.observacao && <span className="pessoa-obs">{p.observacao}</span>}
                  </label>
                  <div className="acoes">
                    <button type="button" className="secundario" onClick={() => setEditando(p)}>
                      Editar
                    </button>
                    <button type="button" className="remover" aria-label={`Remover ${p.nome}`} onClick={() => remover(p)}>
                      ×
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {editando ? (
            <EditorParticipante
              key={editando === "novo" ? "novo" : editando.id}
              inicial={editando === "novo" ? null : editando}
              onSalvar={salvarParticipante}
              onCancelar={() => setEditando(null)}
            />
          ) : (
            <div className="linha rodape-lista">
              <p className="dica">As mudanças ficam salvas para todos que usam o site. Desmarque para deixar alguém fora só desta escala.</p>
              <div className="linha">
                <button type="button" className="secundario" onClick={recarregar}>
                  Atualizar lista
                </button>
                <button type="button" className="secundario" onClick={() => setEditando("novo")}>
                  Adicionar pessoa
                </button>
              </div>
            </div>
          )}
        </fieldset>

        <fieldset className="campo turnos">
          <legend>Tipo de plantão</legend>
          <div className="alternar quebra" role="radiogroup" aria-label="Tipo de plantão">
            {MODELOS.map((m) => (
              <button
                key={m.valor}
                type="button"
                role="radio"
                aria-checked={modelo === m.valor}
                className={modelo === m.valor ? "ativo" : ""}
                onClick={() => escolherModelo(m.valor)}
              >
                {m.rotulo}
              </button>
            ))}
          </div>

          {modelo !== "personalizado" && (
            <label className="hora">
              Primeiro plantão começa às
              <input type="time" value={comeca} onChange={(e) => mudarComeco(e.target.value)} />
            </label>
          )}

          {turnos.map((t, i) => (
            <div className="turno" key={i}>
              <input
                aria-label={`Nome do plantão ${i + 1}`}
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
              <span className="duracao">{fmtHoras(duracaoHoras(t))}</span>
              {modelo === "personalizado" && turnos.length > 1 ? (
                <button
                  type="button"
                  className="remover"
                  aria-label={`Remover plantão ${t.nome}`}
                  onClick={() => setTurnos(turnos.filter((_, idx) => idx !== i))}
                >
                  ×
                </button>
              ) : (
                <span />
              )}
            </div>
          ))}

          <div className="linha rodape-lista">
            <p className={totalHoras > 24 ? "erro" : "dica"}>
              {totalHoras === 24
                ? "Os plantões cobrem as 24 horas do dia."
                : totalHoras > 24
                  ? `Os plantões somam ${fmtHoras(totalHoras)}: passa de 24h, algum se sobrepõe.`
                  : `Os plantões cobrem ${fmtHoras(totalHoras)} do dia; o resto fica sem ninguém.`}
            </p>
            {modelo === "personalizado" && turnos.length < MAX_TURNOS && (
              <button type="button" className="secundario" onClick={adicionarTurno}>
                Adicionar plantão
              </button>
            )}
          </div>
        </fieldset>

        <div className="grade">
          <div className="campo">
            <label htmlFor="porturno">Pessoas por plantão</label>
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

        {porTurno === 1 && precisamDeAjuda.length > 0 && (
          <p className="dica">
            Com 1 pessoa por plantão, não {precisamDeAjuda.length === 1 ? "entra" : "entram"} na escala:{" "}
            {precisamDeAjuda.map((p) => p.nome).join(", ")}. Use 2 ou mais para incluir.
          </p>
        )}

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

        <button type="button" className="gerar" onClick={gerar} disabled={carregando || escolhidos.length === 0}>
          {carregando ? "Sorteando…" : "Gerar escala"}
        </button>
      </section>

      {confirmacao && (
        <section className="painel confirmacao" ref={painelConfirmacao} tabIndex={-1} aria-labelledby="conf-titulo">
          <h2 id="conf-titulo">Faltam pessoas para respeitar o descanso</h2>
          <p>{confirmacao.motivo} Como você quer resolver?</p>
          <ul>
            {confirmacao.opcoes.map((o) => (
              <li key={o.id}>
                <div>
                  <strong>{o.titulo}</strong>
                  <p>{o.detalhe}</p>
                </div>
                <button type="button" className="secundario" aria-label={`Escolher: ${o.titulo}`} onClick={() => escolherOpcao(o)}>
                  Escolher
                </button>
              </li>
            ))}
          </ul>
          {confirmacao.pessoasAMais !== null && (
            <p className="dica">
              Outra saída: incluir mais {confirmacao.pessoasAMais}{" "}
              {confirmacao.pessoasAMais === 1 ? "pessoa que possa" : "pessoas que possam"} em qualquer horário e{" "}
              {confirmacao.pessoasAMais === 1 ? "consiga" : "consigam"} locomover a vó Maria.
            </p>
          )}
        </section>
      )}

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

          {escala.avisos.length > 0 && (
            <div className="painel avisos" role="status">
              <h3>Atenção</h3>
              <ul>
                {escala.avisos.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}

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
                      {t.faltam > 0 && <li className="falta">
                          Falta {t.faltam}
                          {t.faltaLocomover && escala.porTurno > 1 && " (quem locomova)"}
                        </li>}
                    </ul>
                  </div>
                ))}
              </article>
            ))}
          </div>

          <div className="painel totais">
            <h3>Quanto cada um cuida</h3>
            <ul>
              {escala.totais.map((t) => (
                <li key={t.nome}>
                  <span>
                    {t.nome}
                    <small>
                      {t.turnos} {t.turnos === 1 ? "plantão" : "plantões"} · podia em {t.possiveis}
                    </small>
                  </span>
                  <b>{fmtHoras(t.horas)}</b>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </main>
  );
}
