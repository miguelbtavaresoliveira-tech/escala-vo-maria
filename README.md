# Escala da vó Maria

Gera a escala semanal ou mensal de quem cuida da vó Maria, com sorteio justo.

- **backend/**: Express + TypeScript (porta 3333)
- **frontend/**: React + Vite + TypeScript (porta 5173)

## Como rodar

```bash
npm run install:all
npm run dev:backend    # terminal 1
npm run dev:frontend   # terminal 2
```

Abra http://localhost:5173

## Como funciona o sorteio

1. Você informa os participantes, o nome e o horário dos dois períodos do dia e quantas pessoas ficam por período.
2. Escolhe semana (domingo a sábado) ou mês e uma data qualquer dentro do período.
3. Ao clicar em **Gerar escala**, todos os dias já saem sorteados.

A cada dia, quem cuidou menos vezes tem prioridade; no empate, quem não cuidou no dia anterior; e o resto é aleatório.

## Exportar em CSV

O botão **Baixar CSV** gera um arquivo (separador `;`, UTF-8 com BOM) que abre direto no Excel, com uma linha por período: data, dia da semana, período, início, fim e pessoas.
