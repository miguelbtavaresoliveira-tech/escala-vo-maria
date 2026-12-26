import fs from "fs";
import path from "path";
import { Pool } from "pg";

export const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
export type DiaSemana = (typeof DIAS)[number];

/** Uma faixa de horário em que a pessoa pode ficar. Se "ate" for menor ou igual a "das", vai até o dia seguinte. */
export interface Janela {
  dias: DiaSemana[];
  das: string; // HH:MM
  ate: string; // HH:MM ou 24:00
}

export interface Participante {
  id?: number;
  nome: string;
  disponibilidade: "sempre" | Janela[];
  ausencias: string[]; // AAAA-MM-DD: dias inteiros em que a pessoa não pode
  /** false = não tem força para locomover a paciente, então só entra junto de alguém que tenha. */
  podeLocomover?: boolean;
  observacao?: string;
}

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

/** Confere e padroniza uma pessoa (nome, horários, ausências, observação). */
export function validarParticipante(item: unknown): { participante: Participante } | { erro: string } {
  const obj = (typeof item === "string" ? { nome: item } : item ?? {}) as Record<string, unknown>;
  const nome = String(obj.nome ?? "").trim();
  if (!nome) return { erro: "Informe o nome do participante." };
  if (nome.length > 60) return { erro: `O nome "${nome.slice(0, 20)}…" é longo demais.` };

  let disponibilidade: Participante["disponibilidade"] = "sempre";
  const disp = obj.disponibilidade;
  if (Array.isArray(disp) && disp.length > 0) {
    disponibilidade = [];
    for (const j of disp as Record<string, unknown>[]) {
      const dias = lerDias(j?.dias);
      if (!dias || dias.length === 0) {
        return { erro: `${nome}: escolha pelo menos um dia da semana em cada horário.` };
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

  const ausencias = Array.isArray(obj.ausencias) ? [...new Set(obj.ausencias.map(String))].sort() : [];
  const ruim = ausencias.find((a) => !DATA.test(a));
  if (ruim) return { erro: `${nome}: data de ausência inválida "${ruim}". Use AAAA-MM-DD.` };

  const p: Participante = { nome, disponibilidade, ausencias };
  if (typeof obj.id === "number") p.id = obj.id;
  if (typeof obj.podeLocomover === "boolean") p.podeLocomover = obj.podeLocomover;
  if (typeof obj.observacao === "string" && obj.observacao.trim()) p.observacao = obj.observacao.trim().slice(0, 300);
  return { participante: p };
}

/** Confere uma lista inteira (usada ao gerar a escala). */
export function validarParticipantes(bruto: unknown): { participantes: Participante[] } | { erro: string } {
  if (!Array.isArray(bruto)) return { erro: "A lista de participantes precisa ser uma lista ([ ... ])." };
  const lista: Participante[] = [];
  const vistos = new Set<string>();
  for (const item of bruto) {
    const r = validarParticipante(item);
    if ("erro" in r) return r;
    const chave = r.participante.nome.toLowerCase();
    if (vistos.has(chave)) return { erro: `${r.participante.nome} aparece mais de uma vez.` };
    vistos.add(chave);
    lista.push(r.participante);
  }
  return { participantes: lista };
}

/* ------------------------------------------------------------------------------------------
 * Onde os participantes ficam guardados.
 * Com DATABASE_URL (Neon/Postgres): na tabela "participantes", que todos os usuários do site veem.
 * Sem DATABASE_URL (só para desenvolver sem banco): no arquivo data/participantes.json.
 * ---------------------------------------------------------------------------------------- */

/** Erro com mensagem para mostrar ao usuário e o status HTTP correspondente. */
export class ErroDeUso extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const URL_BANCO = process.env.DATABASE_URL;
const banco = URL_BANCO ? new Pool({ connectionString: URL_BANCO, max: 3 }) : null;
const ARQUIVO = process.env.PARTICIPANTES_ARQUIVO ?? path.join(__dirname, "..", "data", "participantes.json");

export const usandoBanco = () => banco !== null;

/** Cria a tabela se ainda não existir e acrescenta as colunas que vieram depois. */
export async function prepararBanco() {
  if (!banco) return;
  await banco.query(`
    CREATE TABLE IF NOT EXISTS participantes (
      id SERIAL PRIMARY KEY,
      nome TEXT NOT NULL,
      disponibilidade JSONB NOT NULL DEFAULT '"sempre"',
      ausencias JSONB NOT NULL DEFAULT '[]',
      observacao TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await banco.query(
    "ALTER TABLE participantes ADD COLUMN IF NOT EXISTS pode_locomover BOOLEAN NOT NULL DEFAULT true"
  );
  await banco.query(
    "CREATE UNIQUE INDEX IF NOT EXISTS participantes_nome_unico ON participantes (lower(nome))"
  );
}

interface Linha {
  id: number;
  nome: string;
  disponibilidade: Participante["disponibilidade"];
  ausencias: string[];
  pode_locomover: boolean;
  observacao: string | null;
}

const daLinha = (l: Linha): Participante => {
  const p: Participante = {
    id: l.id,
    nome: l.nome,
    disponibilidade: l.disponibilidade,
    ausencias: l.ausencias,
    podeLocomover: l.pode_locomover,
  };
  if (l.observacao) p.observacao = l.observacao;
  return p;
};

const COLUNAS = "id, nome, disponibilidade, ausencias, pode_locomover, observacao";

const nomeRepetido = (e: unknown, nome: string) => {
  if ((e as { code?: string }).code === "23505") return new ErroDeUso(`Já existe um participante chamado ${nome}.`, 409);
  return e;
};

// --- arquivo (sem banco) ---
function lerArquivo(): Participante[] {
  if (!fs.existsSync(ARQUIVO)) return [];
  const dados = JSON.parse(fs.readFileSync(ARQUIVO, "utf8").replace(/^﻿/, ""));
  const lista = Array.isArray(dados) ? dados : dados?.participantes;
  const r = validarParticipantes(lista ?? []);
  if ("erro" in r) throw new ErroDeUso(`Arquivo de participantes com erro: ${r.erro}`, 500);
  return r.participantes.map((p, i) => ({ ...p, id: p.id ?? i + 1 }));
}
function gravarArquivo(lista: Participante[]) {
  fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true });
  fs.writeFileSync(ARQUIVO, JSON.stringify({ participantes: lista }, null, 2) + "\n");
}

// --- operações ---
export async function listarParticipantes(): Promise<Participante[]> {
  if (!banco) return lerArquivo();
  const { rows } = await banco.query<Linha>(
    `SELECT ${COLUNAS} FROM participantes ORDER BY id`
  );
  return rows.map(daLinha);
}

export async function criarParticipante(p: Participante): Promise<Participante> {
  if (!banco) {
    const lista = lerArquivo();
    if (lista.some((x) => x.nome.toLowerCase() === p.nome.toLowerCase())) {
      throw new ErroDeUso(`Já existe um participante chamado ${p.nome}.`, 409);
    }
    const novo = { ...p, id: Math.max(0, ...lista.map((x) => x.id!)) + 1 };
    gravarArquivo([...lista, novo]);
    return novo;
  }
  try {
    const { rows } = await banco.query<Linha>(
      `INSERT INTO participantes (nome, disponibilidade, ausencias, observacao, pode_locomover)
       VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUNAS}`,
      [p.nome, JSON.stringify(p.disponibilidade), JSON.stringify(p.ausencias), p.observacao ?? null, p.podeLocomover ?? true]
    );
    return daLinha(rows[0]);
  } catch (e) {
    throw nomeRepetido(e, p.nome);
  }
}

export async function atualizarParticipante(id: number, p: Participante): Promise<Participante> {
  if (!banco) {
    const lista = lerArquivo();
    const i = lista.findIndex((x) => x.id === id);
    if (i < 0) throw new ErroDeUso("Participante não encontrado.", 404);
    if (lista.some((x) => x.id !== id && x.nome.toLowerCase() === p.nome.toLowerCase())) {
      throw new ErroDeUso(`Já existe um participante chamado ${p.nome}.`, 409);
    }
    lista[i] = { ...p, id, podeLocomover: p.podeLocomover ?? lista[i].podeLocomover };
    gravarArquivo(lista);
    return lista[i];
  }
  try {
    const { rows } = await banco.query<Linha>(
      `UPDATE participantes SET nome = $2, disponibilidade = $3, ausencias = $4, observacao = $5,
              pode_locomover = COALESCE($6, pode_locomover)
       WHERE id = $1 RETURNING ${COLUNAS}`,
      [id, p.nome, JSON.stringify(p.disponibilidade), JSON.stringify(p.ausencias), p.observacao ?? null, p.podeLocomover ?? null]
    );
    if (rows.length === 0) throw new ErroDeUso("Participante não encontrado.", 404);
    return daLinha(rows[0]);
  } catch (e) {
    throw nomeRepetido(e, p.nome);
  }
}

export async function removerParticipante(id: number): Promise<void> {
  if (!banco) {
    const lista = lerArquivo();
    if (!lista.some((x) => x.id === id)) throw new ErroDeUso("Participante não encontrado.", 404);
    gravarArquivo(lista.filter((x) => x.id !== id));
    return;
  }
  const { rowCount } = await banco.query("DELETE FROM participantes WHERE id = $1", [id]);
  if (!rowCount) throw new ErroDeUso("Participante não encontrado.", 404);
}
