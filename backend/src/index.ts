import "./env";
import express, { NextFunction, Request, Response } from "express";
import { ConfigTurno, duracao, Periodo, planejarEscala } from "./escala";
import {
  atualizarParticipante,
  criarParticipante,
  ErroDeUso,
  listarParticipantes,
  prepararBanco,
  removerParticipante,
  usandoBanco,
  validarParticipante,
  validarParticipantes,
} from "./participantes";

const app = express();
app.use(express.json());

const HORARIO = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_TURNOS = 6;

/** Repassa erros de rotas assíncronas para o tratador de erros do Express. */
const assincrona =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

const lerId = (req: Request) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) throw new ErroDeUso("Id de participante inválido.");
  return id;
};

const corpoParticipante = (req: Request) => {
  const r = validarParticipante(req.body);
  if ("erro" in r) throw new ErroDeUso(r.erro);
  return r.participante;
};

app.get("/api/saude", (_req, res) => {
  res.json({ ok: true, banco: usandoBanco() });
});

/** Lista todos os participantes com seus horários. */
app.get(
  "/api/participantes",
  assincrona(async (_req, res) => {
    res.json({ participantes: await listarParticipantes() });
  })
);

/** Cria um participante. Corpo: { nome, disponibilidade, ausencias?, podeLocomover?, observacao? } */
app.post(
  "/api/participantes",
  assincrona(async (req, res) => {
    res.status(201).json(await criarParticipante(corpoParticipante(req)));
  })
);

/** Altera nome, horários, ausências ou observação de um participante (substitui tudo). */
app.put(
  "/api/participantes/:id",
  assincrona(async (req, res) => {
    res.json(await atualizarParticipante(lerId(req), corpoParticipante(req)));
  })
);

/** Remove um participante. */
app.delete(
  "/api/participantes/:id",
  assincrona(async (req, res) => {
    await removerParticipante(lerId(req));
    res.status(204).end();
  })
);

app.post("/api/escala", (req, res) => {
  const { participantes, porTurno, periodo, referencia, turnos } = req.body ?? {};

  const lista = validarParticipantes(participantes);
  if ("erro" in lista) return res.status(400).json(lista);
  const pessoas = lista.participantes;
  if (pessoas.length < 1) {
    return res.status(400).json({ erro: "Escolha pelo menos um participante." });
  }

  if (pessoas.every((p) => p.podeLocomover === false)) {
    return res.status(400).json({
      erro: "Nenhum dos participantes escolhidos consegue locomover a vó Maria. Inclua pelo menos uma pessoa que consiga.",
    });
  }

  const quantidade = Number(porTurno);
  if (!Number.isInteger(quantidade) || quantidade < 1) {
    return res.status(400).json({ erro: "A quantidade de pessoas por plantão deve ser 1 ou mais." });
  }
  if (quantidade > pessoas.length) {
    return res.status(400).json({
      erro: `Você pediu ${quantidade} pessoas por plantão, mas só há ${pessoas.length} participantes.`,
    });
  }

  if (periodo !== "semanal" && periodo !== "mensal") {
    return res.status(400).json({ erro: "Escolha o período: semanal ou mensal." });
  }
  if (typeof referencia !== "string" || !/^\d{4}-\d{2}(-\d{2})?$/.test(referencia)) {
    return res.status(400).json({ erro: "Data de referência inválida." });
  }

  if (!Array.isArray(turnos) || turnos.length < 1 || turnos.length > MAX_TURNOS) {
    return res.status(400).json({ erro: `Informe de 1 a ${MAX_TURNOS} plantões por dia.` });
  }
  const configTurnos: ConfigTurno[] = [];
  for (const t of turnos) {
    const nome = String(t?.nome ?? "").trim();
    if (!nome || nome.length > 30) {
      return res.status(400).json({ erro: "Cada plantão precisa de um nome de até 30 letras." });
    }
    if (!HORARIO.test(String(t?.inicio)) || !HORARIO.test(String(t?.fim))) {
      return res.status(400).json({ erro: `Horário inválido no plantão "${nome}". Use HH:MM.` });
    }
    configTurnos.push({ nome, inicio: t.inicio, fim: t.fim });
  }
  const totalMin = configTurnos.reduce((s, t) => s + duracao(t), 0);
  if (totalMin > 24 * 60) {
    return res.status(400).json({ erro: "Os plantões somam mais de 24 horas por dia: algum está sobrando ou se sobrepõe." });
  }

  const ref = referencia.length === 7 ? `${referencia}-01` : referencia;
  res.json(planejarEscala(pessoas, quantidade, periodo as Periodo, ref, configTurnos));
});

app.use((erro: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (erro instanceof ErroDeUso) return res.status(erro.status).json({ erro: erro.message });
  if (erro instanceof SyntaxError) return res.status(400).json({ erro: "JSON inválido no corpo da requisição." });
  console.error(erro);
  res.status(500).json({ erro: "Erro no servidor. Tente de novo em instantes." });
});

const PORTA = Number(process.env.PORT) || 3333;
prepararBanco()
  .then(() => {
    app.listen(PORTA, () =>
      console.log(
        `API da escala rodando em http://localhost:${PORTA} ` +
          (usandoBanco() ? "(participantes no banco)" : "(participantes no arquivo data/participantes.json)")
      )
    );
  })
  .catch((e) => {
    console.error("Não consegui preparar o banco de dados:", e);
    process.exit(1);
  });
