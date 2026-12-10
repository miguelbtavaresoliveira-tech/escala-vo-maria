import { DIAS, Participante } from "./participantes";

export type Periodo = "semanal" | "mensal";

/** Um plantão do dia (ex.: Dia 07:00–19:00). Se o fim for menor ou igual ao início, termina no dia seguinte. */
export interface ConfigTurno {
  nome: string;
  inicio: string; // HH:MM
  fim: string; // HH:MM
}

export interface Turno extends ConfigTurno {
  horas: number;
  pessoas: string[];
  faltam: number;
}

export interface Dia {
  data: string; // AAAA-MM-DD
  diaSemana: string;
  turnos: Turno[];
}

export interface Total {
  nome: string;
  turnos: number;
  horas: number;
  /** Em quantos plantões do período a pessoa poderia ficar, pela disponibilidade dela. */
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

const NOMES_DIA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

const DIA = 24 * 60; // minutos
const UM_DIA_MS = 86_400_000;

const paraTexto = (d: Date) => d.toISOString().slice(0, 10);
const curta = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const minutos = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return a * 60 + b;
};

/** Duração em minutos; atravessa a meia-noite quando o fim é menor que o início, e início = fim é 24h. */
export const duracao = (t: ConfigTurno) => (minutos(t.fim) - minutos(t.inicio) + DIA) % DIA || DIA;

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
 * Faixas de tempo (em minutos desde 00:00 do primeiro dia) em que a pessoa está disponível,
 * já juntando faixas que se encostam (ex.: seg 17:00–24:00 + ter 00:00–07:00).
 */
function faixasLivres(p: Participante, nDias: number, semana0: number): [number, number][] {
  if (p.disponibilidade === "sempre") return [[-DIA, (nDias + 2) * DIA]];

  const faixas: [number, number][] = [];
  for (let d = -1; d <= nDias; d++) {
    const ds = DIAS[(((semana0 + d) % 7) + 7) % 7];
    for (const j of p.disponibilidade) {
      if (!j.dias.includes(ds)) continue;
      const das = minutos(j.das);
      const ate = minutos(j.ate);
      faixas.push([d * DIA + das, (ate > das ? d : d + 1) * DIA + ate]);
    }
  }
  faixas.sort((a, b) => a[0] - b[0]);

  const unidas: [number, number][] = [];
  for (const [a, b] of faixas) {
    const ultima = unidas[unidas.length - 1];
    if (ultima && a <= ultima[1]) ultima[1] = Math.max(ultima[1], b);
    else unidas.push([a, b]);
  }
  return unidas;
}

interface Vaga {
  dia: number;
  idx: number;
  ini: number;
  fim: number;
  dur: number;
  pessoas: string[];
}

/**
 * Monta a escala em duas etapas.
 *
 * 1. Rodadas: percorre os plantões em ordem e, para cada um, olha só quem está disponível
 *    no horário inteiro. Entre esses, escolhe quem acumulou menos horas; no empate, quem
 *    ainda não foi nesta rodada (quando todos já foram, começa uma rodada nova); depois, sorteio.
 *    Evita colocar a mesma pessoa em dois plantões colados (ex.: noite e em seguida dia).
 * 2. Ajuste fino: enquanto der para passar um plantão de quem tem mais horas para alguém
 *    disponível com menos horas (sem colar plantões), passa. Isso corrige os desequilíbrios
 *    que sobram por causa das restrições de horário.
 */
export function gerarEscala(
  participantes: Participante[],
  porTurno: number,
  periodo: Periodo,
  referencia: string,
  turnos: ConfigTurno[]
): Escala {
  const datas = listarDatas(periodo, referencia);
  const nDias = datas.length;
  const t0 = datas[0].getTime();
  const nomes = participantes.map((p) => p.nome);

  const vagas: Vaga[] = [];
  datas.forEach((_, dia) =>
    turnos.forEach((t, idx) => {
      const ini = dia * DIA + minutos(t.inicio);
      const dur = duracao(t);
      vagas.push({ dia, idx, ini, fim: ini + dur, dur, pessoas: [] });
    })
  );

  // Em quais plantões cada pessoa pode ficar
  const pode = new Map<string, Set<Vaga>>();
  for (const p of participantes) {
    const livres = faixasLivres(p, nDias, datas[0].getUTCDay());
    const fora = p.ausencias.map((a) => Math.round((lerData(a).getTime() - t0) / UM_DIA_MS));
    pode.set(
      p.nome,
      new Set(
        vagas.filter(
          (v) =>
            livres.some(([a, b]) => a <= v.ini && b >= v.fim) &&
            !fora.some((d) => v.ini < (d + 1) * DIA && v.fim > d * DIA)
        )
      )
    );
  }

  const agenda = new Map<string, Vaga[]>(nomes.map((n) => [n, []]));
  const carga = new Map<string, number>(nomes.map((n) => [n, 0]));

  const sobrepoe = (nome: string, v: Vaga) =>
    agenda.get(nome)!.some((o) => o !== v && v.ini < o.fim && v.fim > o.ini);
  const colado = (nome: string, v: Vaga) =>
    agenda.get(nome)!.some((o) => o !== v && (o.fim === v.ini || o.ini === v.fim));
  const cabe = (nome: string, v: Vaga) =>
    pode.get(nome)!.has(v) && !v.pessoas.includes(nome) && !sobrepoe(nome, v);

  const colocar = (nome: string, v: Vaga) => {
    v.pessoas.push(nome);
    agenda.get(nome)!.push(v);
    carga.set(nome, carga.get(nome)! + v.dur);
  };
  const tirar = (nome: string, v: Vaga) => {
    v.pessoas.splice(v.pessoas.indexOf(nome), 1);
    agenda.set(nome, agenda.get(nome)!.filter((o) => o !== v));
    carga.set(nome, carga.get(nome)! - v.dur);
  };

  // 1. Rodadas
  let rodada = new Set(nomes);
  const emOrdem = [...vagas].sort((a, b) => a.ini - b.ini || a.idx - b.idx);
  for (const v of emOrdem) {
    for (let k = 0; k < porTurno; k++) {
      const candidatos = embaralhar(nomes.filter((n) => cabe(n, v)));
      if (candidatos.length === 0) break;
      candidatos.sort(
        (a, b) =>
          Number(colado(a, v)) - Number(colado(b, v)) ||
          carga.get(a)! - carga.get(b)! ||
          Number(!rodada.has(a)) - Number(!rodada.has(b))
      );
      const escolhido = candidatos[0];
      colocar(escolhido, v);
      rodada.delete(escolhido);
      if (rodada.size === 0) rodada = new Set(nomes);
    }
  }

  // 2. Ajuste fino: cada troca diminui a diferença entre quem tem mais e quem tem menos horas
  for (let guarda = 0; guarda < 10_000; guarda++) {
    let melhor: { v: Vaga; de: string; para: string; ganho: number } | null = null;
    for (const v of vagas) {
      for (const de of v.pessoas) {
        for (const para of nomes) {
          if (!cabe(para, v)) continue;
          if (colado(para, v) && !colado(de, v)) continue;
          const ganho = carga.get(de)! - carga.get(para)! - v.dur;
          if (ganho > 0 && (!melhor || ganho > melhor.ganho)) melhor = { v, de, para, ganho };
        }
      }
    }
    if (!melhor) break;
    tirar(melhor.de, melhor.v);
    colocar(melhor.para, melhor.v);
  }

  const dias: Dia[] = datas.map((data, d) => ({
    data: paraTexto(data),
    diaSemana: NOMES_DIA[data.getUTCDay()],
    turnos: turnos.map((t, idx) => {
      const v = vagas[d * turnos.length + idx];
      const pessoas = [...v.pessoas].sort((a, b) => nomes.indexOf(a) - nomes.indexOf(b));
      return { ...t, horas: v.dur / 60, pessoas, faltam: porTurno - pessoas.length };
    }),
  }));

  const avisos: string[] = [];
  for (const p of participantes) {
    if (pode.get(p.nome)!.size === 0) {
      avisos.push(
        `${p.nome} não tem disponibilidade que cubra um plantão inteiro neste período. ` +
          `Confira os horários no arquivo ou use plantões mais curtos.`
      );
    }
  }
  for (const dia of dias) {
    for (const t of dia.turnos) {
      if (t.faltam > 0) {
        avisos.push(
          `${curta(dia.data)} (${dia.diaSemana}) · ${t.nome} ${t.inicio}–${t.fim}: ` +
            `falta${t.faltam > 1 ? "m" : ""} ${t.faltam} pessoa${t.faltam > 1 ? "s" : ""}, ninguém mais está disponível.`
        );
      }
    }
  }

  return {
    periodo,
    inicio: dias[0].data,
    fim: dias[dias.length - 1].data,
    porTurno,
    dias,
    totais: nomes.map((nome) => ({
      nome,
      turnos: agenda.get(nome)!.length,
      horas: carga.get(nome)! / 60,
      possiveis: pode.get(nome)!.size,
    })),
    avisos,
  };
}
