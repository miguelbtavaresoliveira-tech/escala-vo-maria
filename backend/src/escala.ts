export type Periodo = "semanal" | "mensal";

/** Configuração de um período do dia (ex.: Manhã 08:00–14:00). */
export interface ConfigTurno {
  nome: string;
  inicio: string; // HH:MM
  fim: string; // HH:MM
}

export interface Turno extends ConfigTurno {
  pessoas: string[];
}

export interface Dia {
  data: string; // AAAA-MM-DD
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

const NOMES_DIA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

const paraTexto = (d: Date) => d.toISOString().slice(0, 10);

function lerData(texto: string): Date {
  const [a, m, d] = texto.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d || 1));
}

function embaralhar<T>(lista: T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

/** Semanal: domingo a sábado da semana da data. Mensal: todos os dias do mês da data. */
export function listarDatas(periodo: Periodo, referencia: string): Date[] {
  const base = lerData(referencia);
  const datas: Date[] = [];

  if (periodo === "semanal") {
    const inicio = new Date(base);
    inicio.setUTCDate(base.getUTCDate() - base.getUTCDay());
    for (let i = 0; i < 7; i++) {
      const d = new Date(inicio);
      d.setUTCDate(inicio.getUTCDate() + i);
      datas.push(d);
    }
  } else {
    const ano = base.getUTCFullYear();
    const mes = base.getUTCMonth();
    const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    for (let dia = 1; dia <= ultimo; dia++) datas.push(new Date(Date.UTC(ano, mes, dia)));
  }
  return datas;
}

/**
 * Sorteio justo, período por período: quem cuidou menos vezes tem prioridade;
 * no empate, quem menos cuidou deste mesmo período do dia (para alternar manhã/tarde);
 * depois, quem não estava no período imediatamente anterior; por fim, aleatório.
 */
export function gerarEscala(
  participantes: string[],
  porTurno: number,
  periodo: Periodo,
  referencia: string,
  turnos: ConfigTurno[]
): Escala {
  const datas = listarDatas(periodo, referencia);
  const contagem = new Map<string, number>(participantes.map((n) => [n, 0]));
  const porPeriodoDoDia = new Map<string, number[]>(
    participantes.map((n) => [n, turnos.map(() => 0)])
  );
  let anterior = new Set<string>();

  const dias: Dia[] = datas.map((data) => ({
    data: paraTexto(data),
    diaSemana: NOMES_DIA[data.getUTCDay()],
    turnos: turnos.map((turno, idx) => {
      const escolhidos = embaralhar(participantes)
        .sort(
          (a, b) =>
            contagem.get(a)! - contagem.get(b)! ||
            porPeriodoDoDia.get(a)![idx] - porPeriodoDoDia.get(b)![idx] ||
            Number(anterior.has(a)) - Number(anterior.has(b))
        )
        .slice(0, porTurno);

      escolhidos.forEach((n) => {
        contagem.set(n, contagem.get(n)! + 1);
        porPeriodoDoDia.get(n)![idx]++;
      });
      anterior = new Set(escolhidos);
      return { ...turno, pessoas: escolhidos };
    }),
  }));

  return {
    periodo,
    inicio: dias[0].data,
    fim: dias[dias.length - 1].data,
    porTurno,
    dias,
    totais: Object.fromEntries(contagem),
  };
}
