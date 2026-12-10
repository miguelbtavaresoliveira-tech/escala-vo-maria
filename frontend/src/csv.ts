import { Escala } from "./types";

export const formatarData = (iso: string) => iso.split("-").reverse().join("/");

const celula = (valor: string) => `"${valor.replace(/"/g, '""')}"`;

/** CSV com ponto e vírgula e BOM, para abrir direto no Excel em português. */
export function escalaParaCsv(escala: Escala): string {
  const linhas: string[][] = [["Data", "Dia da semana", "Período", "Início", "Fim", "Pessoas"]];
  for (const dia of escala.dias) {
    for (const t of dia.turnos) {
      linhas.push([formatarData(dia.data), dia.diaSemana, t.nome, t.inicio, t.fim, t.pessoas.join(", ")]);
    }
  }
  return "\uFEFF" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
}

export function baixarCsv(escala: Escala) {
  const blob = new Blob([escalaParaCsv(escala)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `escala-vo-maria-${escala.inicio}-a-${escala.fim}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
