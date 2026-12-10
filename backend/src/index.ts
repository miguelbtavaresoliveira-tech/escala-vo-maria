import express from "express";
import { ConfigTurno, gerarEscala, Periodo } from "./escala";

const app = express();
app.use(express.json());

const HORARIO = /^([01]\d|2[0-3]):[0-5]\d$/;

app.get("/api/saude", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/escala", (req, res) => {
  const { participantes, porTurno, periodo, referencia, turnos } = req.body ?? {};

  if (!Array.isArray(participantes)) {
    return res.status(400).json({ erro: "Informe a lista de participantes." });
  }

  const nomes: string[] = participantes
    .map((n: unknown) => String(n).trim())
    .filter((n: string) => n.length > 0);

  const unicos = new Set(nomes.map((n) => n.toLowerCase()));
  if (unicos.size !== nomes.length) {
    return res.status(400).json({ erro: "Há nomes repetidos na lista de participantes." });
  }
  if (nomes.length < 1) {
    return res.status(400).json({ erro: "Adicione pelo menos um participante." });
  }

  const quantidade = Number(porTurno);
  if (!Number.isInteger(quantidade) || quantidade < 1) {
    return res.status(400).json({ erro: "A quantidade de pessoas por período deve ser 1 ou mais." });
  }
  if (quantidade > nomes.length) {
    return res.status(400).json({
      erro: `Você pediu ${quantidade} pessoas por período, mas só há ${nomes.length} participantes.`,
    });
  }

  if (periodo !== "semanal" && periodo !== "mensal") {
    return res.status(400).json({ erro: "Escolha o período: semanal ou mensal." });
  }
  if (typeof referencia !== "string" || !/^\d{4}-\d{2}(-\d{2})?$/.test(referencia)) {
    return res.status(400).json({ erro: "Data de referência inválida." });
  }

  if (!Array.isArray(turnos) || turnos.length !== 2) {
    return res.status(400).json({ erro: "Informe os dois períodos do dia." });
  }
  const configTurnos: ConfigTurno[] = [];
  for (const t of turnos) {
    const nome = String(t?.nome ?? "").trim();
    if (!nome || nome.length > 30) {
      return res.status(400).json({ erro: "Cada período precisa de um nome de até 30 letras." });
    }
    if (!HORARIO.test(String(t?.inicio)) || !HORARIO.test(String(t?.fim))) {
      return res.status(400).json({ erro: `Horário inválido no período "${nome}". Use HH:MM.` });
    }
    if (t.inicio === t.fim) {
      return res.status(400).json({ erro: `O período "${nome}" começa e termina no mesmo horário.` });
    }
    configTurnos.push({ nome, inicio: t.inicio, fim: t.fim });
  }

  const ref = referencia.length === 7 ? `${referencia}-01` : referencia;
  res.json(gerarEscala(nomes, quantidade, periodo as Periodo, ref, configTurnos));
});

const PORTA = Number(process.env.PORT) || 3333;
app.listen(PORTA, () => console.log(`API da escala rodando em http://localhost:${PORTA}`));
