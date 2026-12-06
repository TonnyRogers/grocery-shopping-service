# AGENTS.md — grocery-shopping-service

Guia para agentes de IA (e pessoas) que mantêm este repositório. Leia antes de alterar o código.
O system design completo está em [docs/architecture.md](docs/architecture.md). Este arquivo traz as **regras operacionais**.

## O que é

API REST do app *Grocery Shopping* (frontend em `../grocery-shopping-web`): carrinhos de compra com produtos e insights de gasto mensal.
Stack: Node.js ≥ 22 (ESM), TypeScript strict, Fastify 5, zod 4, firebase-admin (Firestore e Auth), Vitest.
Projeto de estudo (MBA Full Cycle Architecture): **clareza didática vale mais que esperteza**. Comente o *porquê* das decisões.

## Comandos

```bash
npm run typecheck        # tsc --noEmit
npm run lint             # eslint
npm test                 # unitários + integração HTTP (memória, sem I/O externo)
npm run test:firestore   # adapters Firestore contra o emulador (requer Java 11+)
npm run dev              # hot reload (precisa de env: veja .env.example)
npm run build            # tsc -> dist/
docker compose up --build  # API + emulador do Firestore
```

Antes de concluir qualquer mudança, rode **typecheck + lint + test**. Se mexeu em `adapters/outbound/persistence/firestore`, rode também `test:firestore`.
Se o `node` do PATH for < 22, use o do nvm: `export PATH=$HOME/.nvm/versions/node/v22.*/bin:$PATH`.

## Arquitetura: a regra que não pode quebrar

Dependências apontam **sempre para dentro**:

```
main  ──>  adapters  ──>  application  ──>  domain
```

| Pasta | Contém | Pode importar | NUNCA importa |
|---|---|---|---|
| `src/domain/` | Agregado `ShoppingCart`, entidade `Product`, VOs `Money`/`Quantity`, erros de domínio | nada externo | application, adapters, fastify, firebase, zod |
| `src/application/` | Casos de uso (1 classe por arquivo), ports (interfaces), DTOs de saída | domain | adapters, fastify, firebase, zod |
| `src/adapters/inbound/http/` | Rotas Fastify, auth, schemas zod, tradução de erros | application, domain | outros adapters |
| `src/adapters/outbound/` | Firestore, memória, relógio, UUID | application (ports), domain | adapters de entrada |
| `src/main/` | Config (env), composition root (`container.ts`), bootstrap | tudo | — |

Checagem rápida de violação: `grep -rE "from '(fastify|firebase-admin|zod)" src/domain src/application` deve vir vazio.

## Convenções

- **Imports ESM com extensão `.js`** em caminhos relativos (`'./money.js'`), inclusive para arquivos `.ts`. Use `import type` para tipos (lint obriga).
- Não há path aliases: use caminhos relativos.
- **Validação em duas camadas:**
  - **formato** (tipos, campos obrigatórios, campos desconhecidos): zod em `adapters/inbound/http/schemas.ts`;
  - **regra de negócio** (nome vazio, preço negativo, limites): no domínio, lançando `InvalidValueError` ou `BusinessRuleViolationError`.

  Não duplique regras de negócio no zod.
- **Erros → HTTP** só em `adapters/inbound/http/error-handler.ts` (RFC 9457 Problem Details):
  - 400: `RequestValidationError` e `InvalidValueError`;
  - 401: `UnauthorizedError`;
  - 403: `ForbiddenError` (só para quem JÁ é membro e não tem o papel; quem não é membro recebe 404);
  - 404: `NotFoundError`;
  - 409: `ConcurrencyConflictError`;
  - 422: `BusinessRuleViolationError`.

  Um erro novo exige um mapeamento novo nesse arquivo.
- **Dinheiro sempre em centavos inteiros** (`Money`). Converta para decimal só no DTO de saída (`toCartOutput`). A API recebe e devolve reais em decimal.
- **Tempo e IDs via ports** (`Clock`, `IdGenerator`). Nunca chame `new Date()` ou `randomUUID()` em domain/application.
- **Datas:** `date` da API é `YYYY-MM-DD` (meia-noite UTC, via `parseCalendarDate`). Os insights agrupam por mês em UTC (limitação conhecida).
- **Nomes da API** seguem o frontend (`products`, `price`, `completed`, `total`, `itemCount`, `date`). Não renomeie sem alinhar com `../grocery-shopping-web/src/models`.
- Código e identificadores em inglês; comentários e docs em português.

## Invariantes do domínio (não contorne)

- Toda mudança em produtos passa pela raiz `ShoppingCart` (`addProduct`/`updateProduct`/`removeProduct`). Nunca chame `product.applyChanges()` de fora do agregado.
- Carrinho `completed` é somente leitura. Carrinho vazio não pode ser finalizado.
- No máximo `ShoppingCart.MAX_PRODUCTS` (200) produtos, porque o agregado é **um** documento Firestore (limite de 1 MiB).
- `total` e `itemCount` são derivados: nunca aceite esses valores do cliente.
- **Compartilhamento:** no máximo `ShoppingCart.MAX_MEMBERS` (2) membros; o dono está sempre em `memberIds` e não sai. Qualquer membro edita e finaliza; só o dono convida, remove o parceiro e exclui. Essas regras de papel ficam no agregado (`createInvite`/`acceptInvite`/`removeMember`/`ensureCanBeDeletedBy`), nunca na rota.
- O código do convite nunca é persistido em claro (só `InviteCodes.hash`) e nunca entra em URL, log ou DTO de carrinho.

## Persistência e concorrência

- Documento: `carts/{cartId}` (coleção raiz), com `memberIds` (acesso via `array-contains`), produtos embutidos e `totalCents`/`itemCount` desnormalizados. O caminho antigo `users/{ownerId}/carts` só existe para o script `scripts/migrate-carts-to-root.ts`. O mapeamento fica em `persistence/cart-snapshot.ts` (domínio ↔ primitivos) e `persistence/firestore/cart-document.ts` (primitivos ↔ Firestore).
- **Lock otimista:** `save()` exige que a `version` armazenada seja igual a `cart.version` e grava `version + 1`. Consequências:
  - **cada caso de uso faz `load → mutar → save` uma única vez**; salvar o mesmo objeto duas vezes gera conflito;
  - carrinho novo tem `version = 0`.
- Toda porta de persistência recebe o `userId` de quem pede e só devolve carrinhos de que ele é **membro**: é ela que garante o isolamento entre usuários. Recurso de quem não é membro responde **404**, nunca 403. Única exceção: `findByInviteCodeHash` (o código é a credencial).
- **Consulta nova no Firestore** com igualdade + range/orderBy em campos diferentes exige índice composto: adicione em `firestore.indexes.json`. O emulador **não** acusa índice faltando; a produção falha.
- Ao mudar o formato do documento, atualize os dois mappers, o adapter in-memory e `tests/integration/firestore/`. Pense em documentos antigos já gravados (campo novo precisa de default na leitura).

## Receitas

**Novo caso de uso**
1. Crie `src/application/use-cases/<verbo-substantivo>.ts`, com uma classe que `implements UseCase<Input, Output>` e recebe ports no construtor. Para carregar o carrinho, use `loadCartOrFail`.
2. Coloque a regra de negócio no agregado ou VO, não no caso de uso.
3. Instancie o caso de uso em `src/main/container.ts`.
4. Escreva o teste unitário com `InMemoryShoppingCartRepository` e um `Clock` fixo.

**Novo endpoint**
1. Crie o schema zod em `schemas.ts` (use `z.strictObject` para bodies).
2. Adicione a rota em `routes/*-routes.ts`, como um controller magro: `parse` → `execute({ userId: currentUser(request).id, ... })` → resposta.
3. Adicione o caso de uso à interface `CartUseCases`/`SharingUseCases`/`InsightsUseCases`.
4. Escreva o teste em `tests/integration/http-api.spec.ts` via `app.inject`.
5. Atualize a tabela da API em `docs/architecture.md` (seção 6).

**Novo adapter de saída (ex.: outro banco)**
1. Implemente as interfaces em `src/application/ports/` dentro de `src/adapters/outbound/...`.
2. Reaproveite `cart-snapshot.ts`.
3. Faça o adapter passar nos mesmos cenários dos testes Firestore (contrato, inclusive o conflito de versão).
4. Selecione o adapter por env em `src/main/config.ts` + `container.ts`. Nenhum outro arquivo deve mudar (Open/Closed).

## Segurança (obrigatório)

- `/v1/*` é autenticado por padrão (hook em `server.ts`). Rota pública nova só com justificativa explícita.
- O `userId` vem **somente** do token (`currentUser(request)`), nunca do body, query ou params. (`memberId` em `DELETE .../members/:memberId` é o ALVO da ação; quem age continua vindo do token.)
- `AUTH_PROVIDER=dev` e `PERSISTENCE_DRIVER=memory` são bloqueados em `NODE_ENV=production` por `config.ts`. Não remova essas travas.
- Nunca versione nem copie para a imagem chaves de service account. Use ADC. Nunca logue tokens: o `redact` do logger cobre `authorization` e `cookie`; mantenha assim.
- Respostas 500 não expõem mensagem interna nem stack.
- Em exemplos, testes e docs use **apenas dados fictícios**.
- Variável de ambiente nova: adicione ao schema em `config.ts`, ao `.env.example` (valor fictício), à tabela do `README.md` e, se for o caso, ao `docker-compose.yml`.

## Docker

O `Dockerfile` é multi-stage com os targets `development` (usado pelo compose, `src` montado como volume), `build`, `prod-deps` e `production` (alpine, usuário `node`, sem devDependencies).
Arquivo novo necessário em runtime de produção precisa ser copiado explicitamente no stage `production` e não pode estar no `.dockerignore`.

## Mantenha a documentação viva

Mudou uma decisão arquitetural, o modelo de dados, a API ou uma limitação? Atualize `docs/architecture.md` no mesmo commit. Mudou um comando, uma variável de ambiente ou o setup? Atualize o `README.md`. Mudou uma regra deste guia? Atualize este arquivo.
