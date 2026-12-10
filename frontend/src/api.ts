import { ConfigTurno, Escala, Participante, Periodo } from "./types";

async function lerResposta<T>(resp: Response, padrao: string): Promise<T> {
  const corpo = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(corpo.erro ?? padrao);
  return corpo as T;
}

export async function carregarParticipantes(): Promise<Participante[]> {
  const resp = await fetch("/api/participantes");
  const corpo = await lerResposta<{ participantes: Participante[] }>(
    resp,
    "Não foi possível carregar os participantes."
  );
  return corpo.participantes;
}

export async function gerarEscala(dados: {
  participantes: Participante[];
  porTurno: number;
  periodo: Periodo;
  referencia: string;
  turnos: ConfigTurno[];
}): Promise<Escala> {
  const resp = await fetch("/api/escala", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
  });
  return lerResposta<Escala>(resp, "Não foi possível gerar a escala.");
}
