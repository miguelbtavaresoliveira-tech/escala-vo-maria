export type Periodo = "semanal" | "mensal";

export interface ConfigTurno {
  nome: string;
  inicio: string;
  fim: string;
}

export interface Turno extends ConfigTurno {
  pessoas: string[];
}

export interface Dia {
  data: string;
  diaSemana: string;
  turnos: Turno[];
}

export interface Escala {
  periodo: Periodo;
  inicio: string;
  fim: string;
  porTurno: number;
  dias: Dia[];
  totais: Record<string, number>;
}
