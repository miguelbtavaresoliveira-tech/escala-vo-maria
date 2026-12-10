import express from "express";
import { ConfigTurno, duracao, gerarEscala, Periodo } from "./escala";
import { carregarParticipantes, validarParticipantes } from "./participantes";

const app = express();
app.use(express.json());

const HORARIO = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_TURNOS = 6;

app.get("/api/saude", (_req, res) => {
  res.json({ ok: true });
});

/** Lista de participantes do arquivo data/participantes.json. */
app.get("/api/participantes", (_req, res) => {
  const resultado = carregarParticipantes();
  if ("erro" in resultado) return res.status(500).json(resultado);
  res.json(resultado);
});

app.post("/api/escala", (req, res) => {
  const { participantes, porTurno, periodo, referencia, turnos } = req.body ?? {};

  const lista = validarParticipantes(participantes);
  if ("erro" in lista) return res.status(400).json(lista);
  const pessoas = lista.participantes;
  if (pessoas.length < 1) {
    return res.status(400).json({ erro: "Escolha pelo menos um participante." });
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
  res.json(gerarEscala(pessoas, quantidade, periodo as Periodo, ref, configTurnos));
});

const PORTA = Number(process.env.PORT) || 3333;
app.listen(PORTA, () => console.log(`API da escala rodando em http://localhost:${PORTA}`));
