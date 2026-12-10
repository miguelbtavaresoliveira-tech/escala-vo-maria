import { ConfigTurno, Escala, Periodo } from "./types";

export async function gerarEscala(dados: {
  participantes: string[];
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
  const corpo = await resp.json();
  if (!resp.ok) throw new Error(corpo.erro ?? "Não foi possível gerar a escala.");
  return corpo as Escala;
}
