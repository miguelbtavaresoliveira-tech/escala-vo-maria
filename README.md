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

## Participantes e horários: `backend/data/participantes.json`

A lista de quem participa fica nesse arquivo. Ele é lido de novo a cada vez, então basta salvar e clicar em **Recarregar** na tela.

```json
{
  "participantes": [
    { "nome": "Ana", "disponibilidade": "sempre" },
    {
      "nome": "Bruno",
      "observacao": "Só depois das 17h em dia útil",
      "disponibilidade": [
        { "dias": ["seg", "ter", "qua", "qui", "sex"], "das": "17:00", "ate": "07:00" },
        { "dias": ["sab", "dom"], "das": "00:00", "ate": "24:00" }
      ],
      "ausencias": ["2026-12-24", "2026-12-25"]
    }
  ]
}
```

- `disponibilidade`: `"sempre"` (ou sem o campo) para qualquer horário, ou uma lista de faixas.
- `dias`: `dom`, `seg`, `ter`, `qua`, `qui`, `sex`, `sab`, ou os atalhos `todos`, `uteis`, `fim de semana`.
- `das` / `ate`: HH:MM. Se `ate` for menor que `das`, a faixa vai até o dia seguinte (`17:00` até `07:00` = da tarde até a manhã seguinte). `24:00` é o fim do dia.
- `ausencias` (opcional): dias inteiros em que a pessoa não pode (AAAA-MM-DD).
- `observacao` (opcional): só aparece na tela.

A pessoa só é colocada num plantão se estiver disponível **do começo ao fim** dele. Quem pode só das 17h às 23h, por exemplo, não cabe num plantão de 12h; a tela avisa quando isso acontece.

Na tela dá para desmarcar alguém só para aquela escala, sem mexer no arquivo.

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
