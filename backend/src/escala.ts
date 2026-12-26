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
  /** true quando ninguém no plantão consegue locomover a paciente. */
  faltaLocomover: boolean;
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

/** Uma saída possível quando não dá para cobrir tudo sem repetir gente em dias seguidos. */
export interface Opcao {
  id: "seguidos" | "vagos" | "menos-pessoas" | "plantao-24h";
  titulo: string;
  detalhe: string;
  escala: Escala;
  /** O que muda no formulário se a pessoa escolher esta opção. */
  ajuste?: { porTurno?: number; turnos?: ConfigTurno[] };
}

export interface Confirmacao {
  motivo: string;
  /** Quantas pessoas a mais resolveriam (null se nem assim). */
  pessoasAMais: number | null;
  opcoes: Opcao[];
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
}

/** Relação entre dois plantões, se a mesma pessoa ficasse nos dois. */
const LIVRE = 0;
const SEGUIDO = 1; // dias seguidos, ou menos de 24h de descanso
const COLADO = 2; // no mesmo dia, ou um começa quando o outro acaba
const SOBREPOSTO = 3; // impossível

function relacao(a: Vaga, b: Vaga): number {
  if (a.ini < b.fim && b.ini < a.fim) return SOBREPOSTO;
  const descanso = Math.max(a.ini - b.fim, b.ini - a.fim);
  if (descanso === 0 || a.dia === b.dia) return COLADO;
  return Math.abs(a.dia - b.dia) < 2 || descanso < DIA ? SEGUIDO : LIVRE;
}

interface Problema {
  participantes: Participante[];
  porTurno: number;
  periodo: Periodo;
  datas: Date[];
  turnos: ConfigTurno[];
  vagas: Vaga[];
  /** rel[a][b] = relação entre as vagas a e b */
  rel: Uint8Array[];
  /** Por vaga, os índices das pessoas disponíveis no horário inteiro. */
  podem: number[][];
}

function montarProblema(
  participantes: Participante[],
  porTurno: number,
  periodo: Periodo,
  referencia: string,
  turnos: ConfigTurno[]
): Problema {
  const datas = listarDatas(periodo, referencia);
  const t0 = datas[0].getTime();
  const vagas: Vaga[] = datas.flatMap((_, dia) =>
    turnos.map((t, idx) => {
      const ini = dia * DIA + minutos(t.inicio);
      const dur = duracao(t);
      return { dia, idx, ini, fim: ini + dur, dur };
    })
  );
  const podem: number[][] = vagas.map(() => []);
  participantes.forEach((p, i) => {
    // Com uma pessoa só por plantão, quem não consegue locomover ficaria sozinho: não entra.
    if (p.podeLocomover === false && porTurno === 1) return;
    const livres = faixasLivres(p, datas.length, datas[0].getUTCDay());
    const fora = p.ausencias.map((a) => Math.round((lerData(a).getTime() - t0) / UM_DIA_MS));
    vagas.forEach((v, k) => {
      if (
        livres.some(([a, b]) => a <= v.ini && b >= v.fim) &&
        !fora.some((d) => v.ini < (d + 1) * DIA && v.fim > d * DIA)
      ) {
        podem[k].push(i);
      }
    });
  });
  const rel = vagas.map((a) => Uint8Array.from(vagas, (b) => relacao(a, b)));
  return { participantes, porTurno, periodo, datas, turnos, vagas, rel, podem };
}

interface Sorteio {
  /** Por vaga, os lugares: índice da pessoa ou -1 se ficou vago. */
  lugares: number[][];
  faltas: number;
  seguidos: number;
  colados: number;
}

const TENTATIVAS = 4;

/**
 * Sorteia a escala por tentativa e melhoria: parte de uma escala vazia e vai trocando pessoas ao
 * acaso, aceitando pioras no começo e cada vez menos no fim (recozimento simulado).
 *
 * Regras que nunca são quebradas: só quem está disponível no horário inteiro, ninguém em dois
 * plantões ao mesmo tempo, e um lugar de cada plantão é sempre de quem consegue locomover a paciente.
 *
 * O que ela procura, nesta ordem de importância:
 * - rigoroso: ninguém em dias seguidos (nunca acontece); menos lugares vagos; horas equilibradas.
 * - flexível: menos lugares vagos; menos plantões colados; menos dias seguidos; horas equilibradas.
 */
function sortear(pb: Problema, rigoroso: boolean): Sorteio {
  let melhor: Sorteio | null = null;
  for (let t = 0; t < TENTATIVAS; t++) {
    const s = tentar(pb, rigoroso);
    if (
      !melhor ||
      s.faltas < melhor.faltas ||
      (s.faltas === melhor.faltas &&
        (s.colados < melhor.colados || (s.colados === melhor.colados && s.seguidos < melhor.seguidos)))
    ) {
      melhor = s;
    }
    if (melhor.faltas === 0 && melhor.colados === 0 && melhor.seguidos === 0) break;
  }
  return melhor!;
}

function tentar(pb: Problema, rigoroso: boolean): Sorteio {
  const { participantes, porTurno, vagas, rel, podem } = pb;
  const PESO_VAGO = rigoroso ? 1_000 : 100_000;
  const PESO = rigoroso ? [0, 3_000, 3_000, Infinity] : [0, 1_000, 10_000, Infinity];

  const fraco = participantes.map((p) => p.podeLocomover === false);
  const media = vagas.reduce((s, v) => s + v.dur, 0) / vagas.length;
  const peso = vagas.map((v) => v.dur / media);

  const lugares = vagas.map(() => new Array<number>(porTurno).fill(-1));
  const agenda: number[][] = participantes.map(() => []);
  const carga = participantes.map(() => 0);

  // tirar/pôr devolvem quanto o custo mudou
  const conflitos = (p: number, v: number) => {
    let c = 0;
    for (const o of agenda[p]) c += PESO[rel[v][o]];
    return c;
  };
  const tirar = (v: number, l: number): number => {
    const p = lugares[v][l];
    if (p < 0) return 0;
    lugares[v][l] = -1;
    agenda[p].splice(agenda[p].indexOf(v), 1);
    const antes = carga[p];
    carga[p] -= peso[v];
    return PESO_VAGO - conflitos(p, v) + carga[p] ** 2 - antes ** 2;
  };
  const por = (v: number, l: number, p: number): number => {
    if (p < 0) return 0;
    const c = conflitos(p, v);
    const antes = carga[p];
    lugares[v][l] = p;
    agenda[p].push(v);
    carga[p] += peso[v];
    return c - PESO_VAGO + carga[p] ** 2 - antes ** 2;
  };
  const aceitaNoPlantao = (v: number, p: number): boolean => {
    if (p < 0) return true;
    if (!podem[v].includes(p) || lugares[v].includes(p)) return false;
    if (agenda[p].some((o) => rel[v][o] === SOBREPOSTO)) return false;
    return !fraco[p] || lugares[v].filter((x) => x >= 0 && fraco[x]).length < porTurno - 1;
  };

  const sorte = (n: number) => Math.floor(Math.random() * n);
  const usaveis = vagas.map((_, v) => v).filter((v) => podem[v].length > 0);
  if (usaveis.length > 0) {
    const passos = 15_000 + usaveis.length * porTurno * 700;
    const T0 = PESO_VAGO / 2;
    const T1 = 0.05;
    const esfriar = Math.pow(T1 / T0, 1 / passos);

    for (let i = 0, T = T0; i < passos; i++, T *= esfriar) {
      const v = usaveis[sorte(usaveis.length)];
      const l = sorte(porTurno);
      const p = lugares[v][l];

      if (Math.random() < 0.5) {
        // Troca a pessoa deste lugar por outra
        const q = podem[v][sorte(podem[v].length)];
        if (q === p) continue;
        let delta = tirar(v, l);
        const cabe = aceitaNoPlantao(v, q);
        if (cabe) delta += por(v, l, q);
        if (!cabe || (delta > 0 && Math.random() >= Math.exp(-delta / T))) {
          if (cabe) tirar(v, l);
          por(v, l, p);
        }
      } else {
        // Troca as pessoas de dois lugares
        const v2 = usaveis[sorte(usaveis.length)];
        const l2 = sorte(porTurno);
        const q = lugares[v2][l2];
        if (v2 === v || p === q) continue;
        let delta = tirar(v, l) + tirar(v2, l2);
        let ok = aceitaNoPlantao(v, q);
        if (ok) {
          delta += por(v, l, q);
          ok = aceitaNoPlantao(v2, p);
          if (ok) delta += por(v2, l2, p);
        }
        if (!ok || (delta > 0 && Math.random() >= Math.exp(-delta / T))) {
          tirar(v, l);
          tirar(v2, l2);
          por(v, l, p);
          por(v2, l2, q);
        }
      }
    }
  }

  // Garantia: no modo rigoroso não sobra nenhuma repetição em dias seguidos.
  if (rigoroso) {
    vagas.forEach((_, v) =>
      lugares[v].forEach((p, l) => {
        if (p >= 0 && agenda[p].some((o) => o !== v && rel[v][o] !== LIVRE)) tirar(v, l);
      })
    );
  }

  let seguidos = 0;
  let colados = 0;
  for (const a of agenda) {
    a.forEach((v, i) =>
      a.slice(i + 1).forEach((o) => {
        if (rel[v][o] === SEGUIDO) seguidos++;
        else if (rel[v][o] === COLADO) colados++;
      })
    );
  }
  const faltas = lugares.reduce((s, x) => s + x.filter((p) => p < 0).length, 0);
  return { lugares, faltas, seguidos, colados };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Transforma o sorteio na escala que a tela mostra, com totais e avisos. */
function paraEscala(pb: Problema, s: Sorteio): Escala {
  const { participantes, porTurno, periodo, datas, turnos, vagas, rel, podem } = pb;

  const dias: Dia[] = datas.map((data, d) => ({
    data: paraTexto(data),
    diaSemana: NOMES_DIA[data.getUTCDay()],
    turnos: turnos.map((t, idx) => {
      const k = d * turnos.length + idx;
      const ids = s.lugares[k].filter((p) => p >= 0).sort((a, b) => a - b);
      return {
        ...t,
        horas: vagas[k].dur / 60,
        pessoas: ids.map((p) => participantes[p].nome),
        faltam: porTurno - ids.length,
        faltaLocomover: !ids.some((p) => participantes[p].podeLocomover !== false),
      };
    }),
  }));

  const avisos: string[] = [];
  const totais: Total[] = participantes.map((p, i) => {
    const minhas = vagas.map((_, k) => k).filter((k) => s.lugares[k].includes(i));
    const possiveis = podem.filter((x) => x.includes(i)).length;

    if (p.podeLocomover === false && porTurno === 1) {
      avisos.push(
        `${p.nome} ficou de fora: não consegue locomover a vó Maria e, com 1 pessoa por plantão, ficaria só. ` +
          `Use 2 pessoas por plantão para incluir ${p.nome}.`
      );
    } else if (possiveis === 0) {
      avisos.push(
        `${p.nome} não tem disponibilidade que cubra um plantão inteiro neste período. ` +
          `Confira os horários no cadastro ou use plantões mais curtos.`
      );
    }

    const onde = (k: number) => `${curta(dias[vagas[k].dia].data)} (${turnos[vagas[k].idx].nome})`;
    const repetidos: string[] = [];
    minhas.forEach((a, x) =>
      minhas.slice(x + 1).forEach((b) => {
        if (rel[a][b] !== LIVRE) repetidos.push(`${onde(a)} e ${onde(b)}`);
      })
    );
    if (repetidos.length > 0) avisos.push(`${p.nome} sem 24h de descanso: ${repetidos.join("; ")}.`);

    return {
      nome: p.nome,
      turnos: minhas.length,
      horas: minhas.reduce((h, k) => h + vagas[k].dur, 0) / 60,
      possiveis,
    };
  });

  for (const dia of dias) {
    for (const t of dia.turnos) {
      if (t.faltam === 0) continue;
      avisos.push(
        `${curta(dia.data)} (${dia.diaSemana}) · ${t.nome} ${t.inicio}–${t.fim}: ` +
          `falta${t.faltam > 1 ? "m" : ""} ${plural(t.faltam, "pessoa", "pessoas")}` +
          (t.faltaLocomover ? ", e uma delas precisa conseguir locomover a vó Maria." : ".")
      );
    }
  }

  return {
    periodo,
    inicio: dias[0].data,
    fim: dias[dias.length - 1].data,
    porTurno,
    dias,
    totais,
    avisos,
  };
}

/**
 * Tenta montar a escala com pelo menos 24h de descanso e sem dias seguidos para ninguém.
 * Se isso deixar plantões vagos que poderiam ser cobertos repetindo gente, não decide sozinho:
 * devolve uma confirmação com as opções, cada uma já com a escala pronta.
 */
export function planejarEscala(
  participantes: Participante[],
  porTurno: number,
  periodo: Periodo,
  referencia: string,
  turnos: ConfigTurno[]
): Escala | { confirmacao: Confirmacao } {
  const montar = (ps: Participante[], qtd: number, ts: ConfigTurno[]) =>
    montarProblema(ps, qtd, periodo, referencia, ts);

  const pb = montar(participantes, porTurno, turnos);
  const rigorosa = sortear(pb, true);
  if (rigorosa.faltas === 0) return paraEscala(pb, rigorosa);
  const flexivel = sortear(pb, false);
  // Repetir gente não ajudaria: o que falta é disponibilidade.
  if (flexivel.faltas >= rigorosa.faltas) return paraEscala(pb, rigorosa);

  /** Avisa quem não receberia nenhum plantão nesta opção (por horário ou por não conseguir locomover). */
  const semPlantao = (e: Escala) => {
    const nomes = e.totais.filter((t) => t.turnos === 0).map((t) => t.nome);
    return nomes.length > 0 ? ` Sem nenhum plantão: ${nomes.join(", ")}.` : "";
  };
  const opcao = (o: Opcao): Opcao => ({ ...o, detalhe: o.detalhe + semPlantao(o.escala) });

  const opcoes: Opcao[] = [];
  const repeticoes = flexivel.seguidos + flexivel.colados;
  opcoes.push(opcao({
    id: "seguidos",
    titulo: "Permitir dias seguidos",
    detalhe:
      `${plural(repeticoes, "vez alguém fica", "vezes alguém fica")} sem as 24h de descanso` +
      (flexivel.colados > 0
        ? `, sendo ${flexivel.colados} em dois plantões no mesmo dia ou um logo depois do outro`
        : "") +
      (flexivel.faltas > 0
        ? `. Mesmo assim, ${plural(flexivel.faltas, "lugar fica vago", "lugares ficam vagos")}.`
        : ". Todos os plantões ficam cobertos."),
    escala: paraEscala(pb, flexivel),
  }));

  for (let qtd = porTurno - 1; qtd >= 1; qtd--) {
    const menor = montar(participantes, qtd, turnos);
    const s = sortear(menor, true);
    if (s.faltas > 0) continue;
    opcoes.push(opcao({
      id: "menos-pessoas",
      titulo: `Usar ${plural(qtd, "pessoa", "pessoas")} por plantão`,
      detalhe: `Todos os plantões ficam cobertos e ninguém vai em dias seguidos.`,
      escala: paraEscala(menor, s),
      ajuste: { porTurno: qtd },
    }));
    break;
  }

  const cobreODia = turnos.reduce((soma, t) => soma + duracao(t), 0) === DIA;
  if (turnos.length > 1 && cobreODia) {
    const inicio = turnos[0].inicio;
    const ts: ConfigTurno[] = [{ nome: "Plantão 24h", inicio, fim: inicio }];
    const longo = montar(participantes, porTurno, ts);
    const s = sortear(longo, true);
    if (s.faltas === 0) {
      opcoes.push(opcao({
        id: "plantao-24h",
        titulo: "Usar plantões de 24 horas",
        detalhe:
          "Todos os plantões ficam cobertos e ninguém vai em dias seguidos, mas cada plantão é mais longo.",
        escala: paraEscala(longo, s),
        ajuste: { turnos: ts },
      }));
    }
  }

  opcoes.push(opcao({
    id: "vagos",
    titulo: "Manter o descanso e deixar vagos",
    detalhe: `Ninguém vai em dias seguidos, mas ${plural(rigorosa.faltas, "lugar fica vago", "lugares ficam vagos")} para você resolver depois.`,
    escala: paraEscala(pb, rigorosa),
  }));

  // Em dois dias seguidos cada pessoa só cobre um lugar, então menos que isto nunca basta.
  const contam = participantes.filter((p) => porTurno > 1 || p.podeLocomover !== false).length;
  const minimo = Math.max(1, 2 * turnos.length * porTurno - contam);
  let pessoasAMais: number | null = null;
  for (let extra = minimo; extra < minimo + 4; extra++) {
    const novos = Array.from({ length: extra }, (_, i): Participante => ({
      nome: `extra ${i}`,
      disponibilidade: "sempre",
      ausencias: [],
    }));
    if (sortear(montar([...participantes, ...novos], porTurno, turnos), true).faltas === 0) {
      pessoasAMais = extra;
      break;
    }
  }

  return {
    confirmacao: {
      motivo:
        `Com ${plural(participantes.length, "participante", "participantes")} e ` +
        `${plural(porTurno, "pessoa", "pessoas")} por plantão, não consegui cobrir todos os plantões ` +
        `sem alguém ir em dias seguidos.` +
        (contam < participantes.length
          ? ` Só ${plural(contam, "deles consegue", "deles conseguem")} locomover a vó Maria, e com 1 pessoa por plantão os outros ficam de fora.`
          : ""),
      pessoasAMais,
      opcoes,
    },
  };
}
