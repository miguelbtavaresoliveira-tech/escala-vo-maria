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
| POST | `/api/participantes` | Cria: `{ nome, disponibilidade, ausencias?, observacao? }` |
| PUT | `/api/participantes/:id` | Altera (envie o participante completo) |
| DELETE | `/api/participantes/:id` | Remove |

`disponibilidade` é `"sempre"` ou uma lista como `[{ "dias": ["seg","ter"], "das": "17:00", "ate": "07:00" }]` (dias: `dom`, `seg`, `ter`, `qua`, `qui`, `sex`, `sab`). `ausencias` é uma lista de datas `AAAA-MM-DD`.

## Tipos de plantão

Escolha 12h (padrão: 07:00–19:00 e 19:00–07:00), 8h, 6h ou 24h e o horário do primeiro plantão; o dia é dividido em partes iguais. Em **Personalizado** você define até 6 plantões com nome e horário livres.

## Como a escala é montada

1. Os plantões são percorridos em ordem. Para cada um, entram na disputa só as pessoas disponíveis no horário inteiro.
2. Entre elas, vai quem acumulou menos horas até ali. No empate, quem ainda não foi na rodada atual (quando todos já foram, começa outra rodada); depois, sorteio.
3. Ninguém fica em dois plantões colados (ex.: noite e logo em seguida dia), a não ser que não haja outra opção.
4. No fim, um ajuste passa plantões de quem ficou com mais horas para quem ficou com menos, sempre que a pessoa puder naquele horário, até não dar mais para equilibrar.

Quem tem pouca disponibilidade pode acabar com menos horas que os outros; o resumo mostra as horas de cada um e em quantos plantões a pessoa podia ficar. Plantões sem ninguém disponível aparecem em vermelho e na lista de avisos.

## Exportar em CSV

O botão **Baixar CSV** gera um arquivo (separador `;`, UTF-8 com BOM) que abre direto no Excel, com uma linha por plantão: data, dia da semana, plantão, início, fim, horas, pessoas e observação.
