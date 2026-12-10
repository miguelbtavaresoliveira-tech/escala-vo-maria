export type Periodo = "semanal" | "mensal";

export interface ConfigTurno {
  nome: string;
  inicio: string;
  fim: string;
}

export interface Janela {
  dias: string[];
  das: string;
  ate: string;
}

export interface Participante {
  id?: number;
  nome: string;
  disponibilidade: "sempre" | Janela[];
  ausencias: string[];
  observacao?: string;
}

export interface Turno extends ConfigTurno {
  horas: number;
  pessoas: string[];
  faltam: number;
}

export interface Dia {
  data: string;
  diaSemana: string;
  turnos: Turno[];
}

export interface Total {
  nome: string;
  turnos: number;
  horas: number;
  possiveis: number;
}

export interface Escala {
  periodo: Periodo;
  inicio: string;
  fim: string;
  porTurno: number;
  dias: Dia[];
  totais: Total[];
  avisos: string[];
}
