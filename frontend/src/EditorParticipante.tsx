import { FormEvent, useState } from "react";
import { formatarData } from "./csv";
import { Janela, Participante } from "./types";

const DIAS: { valor: string; rotulo: string }[] = [
  { valor: "seg", rotulo: "Seg" },
  { valor: "ter", rotulo: "Ter" },
  { valor: "qua", rotulo: "Qua" },
  { valor: "qui", rotulo: "Qui" },
  { valor: "sex", rotulo: "Sex" },
  { valor: "sab", rotulo: "Sáb" },
  { valor: "dom", rotulo: "Dom" },
];

const JANELA_NOVA: Janela = { dias: ["seg", "ter", "qua", "qui", "sex"], das: "17:00", ate: "07:00" };

interface Props {
  inicial: Participante | null;
  onSalvar: (p: Participante) => Promise<void>;
  onCancelar: () => void;
}

/** Formulário para criar ou alterar uma pessoa e os horários em que ela pode ficar. */
export default function EditorParticipante({ inicial, onSalvar, onCancelar }: Props) {
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [sempre, setSempre] = useState(!inicial || inicial.disponibilidade === "sempre");
  const [janelas, setJanelas] = useState<Janela[]>(
    inicial && inicial.disponibilidade !== "sempre"
      ? inicial.disponibilidade.map((j) => ({ ...j, ate: j.ate === "24:00" ? "00:00" : j.ate }))
      : [JANELA_NOVA]
  );
  const [ausencias, setAusencias] = useState<string[]>(inicial?.ausencias ?? []);
  const [novaAusencia, setNovaAusencia] = useState("");
  const [podeLocomover, setPodeLocomover] = useState(inicial?.podeLocomover !== false);
  const [observacao, setObservacao] = useState(inicial?.observacao ?? "");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  function mudarJanela(i: number, mudanca: Partial<Janela>) {
    setJanelas(janelas.map((j, idx) => (idx === i ? { ...j, ...mudanca } : j)));
  }

  function alternarDia(i: number, dia: string) {
    const dias = janelas[i].dias.includes(dia) ? janelas[i].dias.filter((d) => d !== dia) : [...janelas[i].dias, dia];
    mudarJanela(i, { dias });
  }

  function adicionarAusencia() {
    if (!novaAusencia || ausencias.includes(novaAusencia)) return;
    setAusencias([...ausencias, novaAusencia].sort());
    setNovaAusencia("");
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return setErro("Informe o nome.");
    if (!sempre && janelas.length === 0) return setErro("Adicione pelo menos um horário ou marque “Qualquer horário”.");
    if (!sempre && janelas.some((j) => j.dias.length === 0)) return setErro("Cada horário precisa de pelo menos um dia.");
    setErro("");
    setSalvando(true);
    try {
      await onSalvar({
        nome: nome.trim(),
        disponibilidade: sempre ? "sempre" : janelas,
        ausencias,
        podeLocomover,
        observacao: observacao.trim() || undefined,
      });
    } catch (e) {
      setErro((e as Error).message);
      setSalvando(false);
    }
  }

  return (
    <form className="editor" onSubmit={salvar}>
      <h3>{inicial ? `Editar ${inicial.nome}` : "Nova pessoa"}</h3>

      <div className="campo">
        <label htmlFor="ed-nome">Nome</label>
        <input id="ed-nome" value={nome} maxLength={60} autoFocus onChange={(e) => setNome(e.target.value)} />
      </div>

      <div className="campo">
        <span className="rotulo">Consegue locomover a vó Maria?</span>
        <div className="alternar" role="radiogroup" aria-label="Consegue locomover a vó Maria?">
          <button type="button" role="radio" aria-checked={podeLocomover} className={podeLocomover ? "ativo" : ""} onClick={() => setPodeLocomover(true)}>
            Sim
          </button>
          <button type="button" role="radio" aria-checked={!podeLocomover} className={!podeLocomover ? "ativo" : ""} onClick={() => setPodeLocomover(false)}>
            Não, precisa de ajuda
          </button>
        </div>
        {!podeLocomover && <p className="dica">Só entra na escala junto de alguém que consiga.</p>}
      </div>

      <div className="campo">
        <span className="rotulo">Quando pode ficar</span>
        <div className="alternar" role="radiogroup" aria-label="Quando pode ficar">
          <button type="button" role="radio" aria-checked={sempre} className={sempre ? "ativo" : ""} onClick={() => setSempre(true)}>
            Qualquer horário
          </button>
          <button type="button" role="radio" aria-checked={!sempre} className={!sempre ? "ativo" : ""} onClick={() => setSempre(false)}>
            Só em alguns horários
          </button>
        </div>
      </div>

      {!sempre && (
        <div className="campo">
          {janelas.map((j, i) => (
            <div className="janela" key={i}>
              <div className="dias" role="group" aria-label={`Dias do horário ${i + 1}`}>
                {DIAS.map((d) => (
                  <button
                    key={d.valor}
                    type="button"
                    aria-pressed={j.dias.includes(d.valor)}
                    className={j.dias.includes(d.valor) ? "ativo" : ""}
                    onClick={() => alternarDia(i, d.valor)}
                  >
                    {d.rotulo}
                  </button>
                ))}
              </div>
              <div className="linha horas-janela">
                <label className="hora">
                  Das
                  <input type="time" value={j.das} onChange={(e) => mudarJanela(i, { das: e.target.value })} />
                </label>
                <label className="hora">
                  até
                  <input type="time" value={j.ate} onChange={(e) => mudarJanela(i, { ate: e.target.value })} />
                </label>
                {j.das === "00:00" && j.ate === "00:00" ? (
                  <span className="dica">(o dia todo)</span>
                ) : (
                  j.ate <= j.das && <span className="dica">(até o dia seguinte)</span>
                )}
                {janelas.length > 1 && (
                  <button
                    type="button"
                    className="remover"
                    aria-label={`Remover horário ${i + 1}`}
                    onClick={() => setJanelas(janelas.filter((_, idx) => idx !== i))}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
          ))}
          <div className="linha rodape-lista">
            <p className="dica">Ex.: “depois das 17h” = das 17:00 até 00:00. Até 07:00 = vara a noite.</p>
            <button type="button" className="secundario" onClick={() => setJanelas([...janelas, { ...JANELA_NOVA, dias: ["sab", "dom"], das: "00:00", ate: "00:00" }])}>
              Adicionar horário
            </button>
          </div>
        </div>
      )}

      <div className="campo">
        <label htmlFor="ed-ausencia">Dias em que não pode (viagem, compromisso)</label>
        <div className="linha">
          <input id="ed-ausencia" type="date" value={novaAusencia} onChange={(e) => setNovaAusencia(e.target.value)} />
          <button type="button" className="secundario" onClick={adicionarAusencia} disabled={!novaAusencia}>
            Adicionar dia
          </button>
        </div>
        {ausencias.length > 0 && (
          <ul className="chips">
            {ausencias.map((a) => (
              <li key={a}>
                {formatarData(a)}
                <button type="button" aria-label={`Tirar ${formatarData(a)}`} onClick={() => setAusencias(ausencias.filter((x) => x !== a))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="campo">
        <label htmlFor="ed-obs">Observação (opcional)</label>
        <input id="ed-obs" value={observacao} maxLength={300} onChange={(e) => setObservacao(e.target.value)} />
      </div>

      {erro && <p className="erro" role="alert">{erro}</p>}

      <div className="linha">
        <button type="submit" className="gerar" disabled={salvando}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
        <button type="button" className="secundario" onClick={onCancelar} disabled={salvando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
