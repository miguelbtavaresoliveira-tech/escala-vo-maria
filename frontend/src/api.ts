import { ConfigTurno, Confirmacao, Escala, Participante, Periodo } from "./types";

async function lerResposta<T>(resp: Response, padrao: string): Promise<T> {
  if (resp.status === 204) return undefined as T;
  const corpo = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(corpo.erro ?? padrao);
  return corpo as T;
}

const JSON_HEADERS = { "Content-Type": "application/json" };

export async function carregarParticipantes(): Promise<Participante[]> {
  const resp = await fetch("/api/participantes");
  const corpo = await lerResposta<{ participantes: Participante[] }>(
    resp,
    "Não foi possível carregar os participantes."
  );
  return corpo.participantes;
}

export async function criarParticipante(p: Participante): Promise<Participante> {
  const resp = await fetch("/api/participantes", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(p) });
  return lerResposta<Participante>(resp, "Não foi possível salvar o participante.");
}

export async function atualizarParticipante(id: number, p: Participante): Promise<Participante> {
  const resp = await fetch(`/api/participantes/${id}`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(p) });
  return lerResposta<Participante>(resp, "Não foi possível salvar o participante.");
}

export async function removerParticipante(id: number): Promise<void> {
  const resp = await fetch(`/api/participantes/${id}`, { method: "DELETE" });
  return lerResposta<void>(resp, "Não foi possível remover o participante.");
}

/** Devolve a escala pronta ou, se faltar gente para respeitar o descanso, as opções para a pessoa escolher. */
export async function gerarEscala(dados: {
  participantes: Participante[];
  porTurno: number;
  periodo: Periodo;
  referencia: string;
  turnos: ConfigTurno[];
}): Promise<Escala | { confirmacao: Confirmacao }> {
  const resp = await fetch("/api/escala", {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(dados),
  });
  return lerResposta<Escala | { confirmacao: Confirmacao }>(resp, "Não foi possível gerar a escala.");
}
