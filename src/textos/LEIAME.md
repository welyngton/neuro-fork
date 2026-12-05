# Textos do jogo

Todo texto que o jogador lê está nesta pasta. Para mudar uma frase ou traduzir, **não precisa mexer no código das telas**.

| Arquivo | O que tem |
| --- | --- |
| `pt-BR.ts` | Todos os textos em português (menus, missões, dicas, tutorial, Primeiros Passos). É o idioma de referência. |
| `en.ts` | Os mesmos textos em inglês (mesmas chaves). |
| `glossario.ts` | Os verbetes do GLOSSÁRIO (título e explicação em pt-BR e en). |

## Como editar
- Cada linha é `'chave': 'texto'`. Mude só o texto, nunca a chave.
- `{n}`, `{max}` e similares são preenchidos pelo jogo: mantenha do jeito que estão.
- As chaves são agrupadas pelo prefixo: `menu.*`, `design.*`, `tour.*` (tutorial do Berçário), `trail.*` e `tt.*` (Primeiros Passos), `mission.<id>.*`, `tip.*`…
- Tom do jogo: frases curtas, palavras simples e um jeito levemente informal ("a gente", "bora").

## Como traduzir para outro idioma
1. Copie `pt-BR.ts` para `<idioma>.ts` e traduza os textos (as chaves ficam iguais).
2. Registre o idioma em `src/services/i18n/index.ts` (`DICTS` e `LOCALES`).
3. Traduza também os verbetes de `glossario.ts`.
4. Rode `npm test`: o teste de textos avisa se faltar alguma chave.
