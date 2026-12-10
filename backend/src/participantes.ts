import fs from "fs";
import path from "path";

export const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
export type DiaSemana = (typeof DIAS)[number];

/** Uma faixa de horário em que a pessoa pode ficar. Se "ate" for menor ou igual a "das", vai até o dia seguinte. */
export interface Janela {
  dias: DiaSemana[];
  das: string; // HH:MM
  ate: string; // HH:MM ou 24:00
}

export interface Participante {
  nome: string;
  disponibilidade: "sempre" | Janela[];
  ausencias: string[]; // AAAA-MM-DD: dias inteiros em que a pessoa não pode
  observacao?: string;
}

export const ARQUIVO =
  process.env.PARTICIPANTES_ARQUIVO ?? path.join(__dirname, "..", "data", "participantes.json");

const HORA = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

const simplificar = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Aceita "seg", "segunda", "Segunda-feira", e atalhos: "todos", "uteis", "fim de semana". */
function lerDias(valor: unknown): DiaSemana[] | null {
  if (valor === undefined) return [...DIAS];
  const itens = Array.isArray(valor) ? valor : [valor];
  const dias = new Set<DiaSemana>();
  for (const item of itens) {
    const t = simplificar(String(item));
    if (t === "todos") DIAS.forEach((d) => dias.add(d));
    else if (t === "uteis" || t === "dias uteis") ["seg", "ter", "qua", "qui", "sex"].forEach((d) => dias.add(d as DiaSemana));
    else if (t === "fim de semana" || t === "fds") ["sab", "dom"].forEach((d) => dias.add(d as DiaSemana));
    else {
      const d = DIAS.find((x) => t.startsWith(x));
      if (!d) return null;
      dias.add(d);
    }
  }
  return DIAS.filter((d) => dias.has(d));
}

type Resultado = { participantes: Participante[] } | { erro: string };

/** Confere e padroniza a lista, venha ela do arquivo ou da tela. */
export function validarParticipantes(bruto: unknown): Resultado {
  if (!Array.isArray(bruto)) return { erro: "A lista de participantes precisa ser uma lista ([ ... ])." };

  const lista: Participante[] = [];
  const vistos = new Set<string>();

  for (const item of bruto) {
    const obj = (typeof item === "string" ? { nome: item } : item ?? {}) as Record<string, unknown>;
    const nome = String(obj.nome ?? "").trim();
    if (!nome) return { erro: "Há um participante sem nome." };
    if (nome.length > 60) return { erro: `O nome "${nome.slice(0, 20)}…" é longo demais.` };
    if (vistos.has(nome.toLowerCase())) return { erro: `${nome} aparece mais de uma vez.` };
    vistos.add(nome.toLowerCase());

    let disponibilidade: Participante["disponibilidade"] = "sempre";
    const disp = obj.disponibilidade;
    if (Array.isArray(disp) && disp.length > 0) {
      disponibilidade = [];
      for (const j of disp as Record<string, unknown>[]) {
        const dias = lerDias(j?.dias);
        if (!dias || dias.length === 0) {
          return { erro: `${nome}: dia da semana não reconhecido em ${JSON.stringify(j?.dias)}. Use dom, seg, ter, qua, qui, sex, sab.` };
        }
        const das = String(j?.das ?? "");
        const ate = String(j?.ate ?? "");
        if (!HORA.test(das) || das === "24:00" || !HORA.test(ate)) {
          return { erro: `${nome}: horário inválido (das "${das}" até "${ate}"). Use HH:MM, por exemplo 17:00.` };
        }
        disponibilidade.push({ dias, das, ate });
      }
    } else if (disp !== undefined && disp !== "sempre" && !(Array.isArray(disp) && disp.length === 0)) {
      return { erro: `${nome}: "disponibilidade" deve ser "sempre" ou uma lista de horários.` };
    }

    const ausencias = Array.isArray(obj.ausencias) ? obj.ausencias.map(String) : [];
    const ruim = ausencias.find((a) => !DATA.test(a));
    if (ruim) return { erro: `${nome}: data de ausência inválida "${ruim}". Use AAAA-MM-DD.` };

    const p: Participante = { nome, disponibilidade, ausencias };
    if (typeof obj.observacao === "string" && obj.observacao.trim()) p.observacao = obj.observacao.trim();
    lista.push(p);
  }
  return { participantes: lista };
}

/** Lê o arquivo a cada chamada, então dá para editar o JSON sem reiniciar o servidor. */
export function carregarParticipantes(): Resultado {
  let texto: string;
  try {
    texto = fs.readFileSync(ARQUIVO, "utf8");
  } catch {
    return { erro: `Não encontrei o arquivo de participantes (${path.basename(ARQUIVO)}).` };
  }
  let dados: unknown;
  try {
    dados = JSON.parse(texto.replace(/^﻿/, ""));
  } catch (e) {
    return { erro: `O arquivo de participantes tem um erro de formato: ${(e as Error).message}` };
  }
  const lista = Array.isArray(dados) ? dados : (dados as { participantes?: unknown })?.participantes;
  return validarParticipantes(lista);
}
