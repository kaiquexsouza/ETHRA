# ETHRA Design System — Aparência

## Modos

O ETHRA suporta:

- Claro;
- Escuro;
- Sistema.

A preferência é armazenada em `ethra_theme`. O modo Sistema segue `prefers-color-scheme`.

## Aplicação antes do React

`index.html` resolve a preferência antes do primeiro paint e aplica a classe `dark` quando necessário. Isso reduz flash branco em sessões que já utilizavam modo escuro.

O `ThemeProvider` do `next-themes` assume a sincronização durante a aplicação.

## Controle

O Topbar possui um botão de aparência que alterna:

`Claro → Escuro → Sistema → Claro`

O ícone e o texto acessível indicam o estado atual e o próximo.

## Tokens

As superfícies principais continuam usando tokens Tailwind/CSS: background, foreground, card, popover, primary, secondary, muted, border, input, ring e sidebar.

Foram adicionados tokens semânticos para success, warning, info, danger e superfícies.

Novos componentes devem preferir `status-success`, `status-warning`, `status-info`, `status-danger` e `status-neutral` em vez de paletas fixas.

## Compatibilidade

Existe uma camada CSS temporária para adaptar utilitários legados claros (amber/red/emerald/sky/slate) ao tema escuro. Ela permite migração progressiva sem reescrever centenas de componentes de uma só vez.

Essa camada não deve ser usada como justificativa para novos hardcodes.

## Impressão

Modo escuro é preferência de interface. O bloco `@media print` força fundo claro e texto escuro para documentos impressos.

## Segurança visual

Estados críticos devem combinar texto/ícone/rótulo, e não depender apenas de cor. Isso é especialmente importante em Clinical, Regulação, Faturamento, Financeiro e Supply Intelligence.

## Testes

Funções puras de tema são testadas em `tests/theme.test.mjs`. Alterações futuras devem preservar persistência, resolução do modo Sistema e independência da lógica de autorização.
