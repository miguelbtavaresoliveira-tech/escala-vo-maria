# Escala da vó Maria

Gera a escala semanal ou mensal de quem cuida da vó Maria, respeitando os horários de cada pessoa e dividindo as horas da forma mais equilibrada possível.

- **backend/**: Express + TypeScript (porta 3333)
- **frontend/**: React + Vite + TypeScript (porta 5173)

## Como rodar

```bash
npm run install:all
npm run dev:backend    # terminal 1
npm run dev:frontend   # terminal 2
```

Abra http://localhost:5173

## Participantes e horários

Na própria tela: **Adicionar pessoa**, **Editar** e **×** (remover). Para cada pessoa você informa o nome, se pode em qualquer horário ou só em alguns (dias da semana + das/até), os dias em que não pode (viagens etc.) e uma observação. As mudanças valem para todos que usam o site.

A pessoa só é colocada num plantão se estiver disponível **do começo ao fim** dele. Quem pode só das 17h às 23h, por exemplo, não cabe num plantão de 12h; a tela avisa quando isso acontece. Se o "até" for menor que o "das", a faixa vai até o dia seguinte (17:00 até 07:00 = vara a noite).

Desmarcar alguém deixa a pessoa fora só daquela escala, sem apagar o cadastro.

### Onde os dados ficam

- **Com `DATABASE_URL`** (Postgres gratuito no [Neon](https://neon.tech)): na tabela `participantes`, criada sozinha quando o backend sobe.
- **Sem `DATABASE_URL`**: no arquivo `backend/data/participantes.json` (útil para desenvolver sem banco).

Localmente, coloque `DATABASE_URL=...` em `backend/.env` (o arquivo não vai para o git). No Render, adicione `DATABASE_URL` em **Environment** do serviço.

### API

| Método | Caminho | O que faz |
| --- | --- | --- |
| GET | `/api/participantes` | Lista todos |
| POST | `/api/participantes` | Cria: `{ nome, disponibilidade, ausencias?, podeLocomover?, observacao? }` |
| PUT | `/api/participantes/:id` | Altera (envie o participante completo) |
| DELETE | `/api/participantes/:id` | Remove |

`disponibilidade` é `"sempre"` ou uma lista como `[{ "dias": ["seg","ter"], "das": "17:00", "ate": "07:00" }]` (dias: `dom`, `seg`, `ter`, `qua`, `qui`, `sex`, `sab`). `ausencias` é uma lista de datas `AAAA-MM-DD`.

## Tipos de plantão

Escolha 12h (padrão: 07:00–19:00 e 19:00–07:00), 8h, 6h ou 24h e o horário do primeiro plantão; o dia é dividido em partes iguais. Em **Personalizado** você define até 6 plantões com nome e horário livres.

## Como a escala é montada

Regras que nunca são quebradas:

- A pessoa só entra em plantões em que está disponível do começo ao fim, e nunca em dois ao mesmo tempo.
- Todo plantão reserva um lugar para quem **consegue locomover** a vó Maria. Quem não consegue (marcado no cadastro) só entra junto de alguém que consiga; por isso, com 1 pessoa por plantão, fica de fora.

**Descanso:** depois de um plantão, a pessoa descansa pelo menos 24 horas e não volta no dia seguinte (quem vai no dia 1 só volta a partir do dia 3). O dia que conta é o do começo do plantão. Dentro disso, as horas são divididas da forma mais igual possível, com sorteio.

**Quando falta gente** para isso, o site não decide sozinho: mostra as opções (permitir dias seguidos, usar menos pessoas por plantão, plantões de 24h ou deixar lugares vagos), cada uma já calculada, e diz quantas pessoas a mais resolveriam.

Cada escala é sorteada sem olhar a anterior: ao gerar uma nova semana ou mês, confira se quem ficou no último dia não caiu no primeiro.

## Exportar em CSV

O botão **Baixar CSV** gera um arquivo (separador `;`, UTF-8 com BOM) que abre direto no Excel, com uma linha por plantão: data, dia da semana, plantão, início, fim, horas, pessoas e observação.
