# System Design — Grocery Shopping Service

> Material de estudo: cada decisão traz o **porquê** e o **trade-off**, ligando o código aos conceitos de Arquitetura Hexagonal, Clean Architecture, DDD e SOLID.

## 1. Contexto e requisitos

O frontend (`grocery-shopping-web`) guarda hoje as listas no `localStorage`: os dados ficam presos a um único navegador, não sincronizam entre dispositivos e se perdem quando o cache é limpo. Este serviço passa a ser a **fonte da verdade**.

**Requisitos funcionais** (derivados das telas do frontend)

| Tela | Capacidade |
|---|---|
| Criar lista | Criar carrinho (nome + data da compra) |
| Dashboard / Listas | Listar carrinhos ativos e finalizados |
| Detalhes | Ver, renomear, reagendar, finalizar e excluir carrinho |
| Adicionar produto | Adicionar, editar, marcar como pego e remover produtos |
| Insights | Gasto mensal e variação em relação ao mês anterior |
| Compartilhar | O dono convida o parceiro (link); os dois veem, editam, marcam itens e finalizam. A lista mostra próprios e compartilhados, com destaque visual |

**Requisitos não funcionais**

- **Segurança:** cada usuário só acessa os próprios carrinhos e os compartilhados com ele; autenticação obrigatória.
- **Consistência:** edições simultâneas (celular + desktop) não podem se sobrescrever em silêncio.
- **Operação:** roda em container, sem estado no processo (stateless), escala horizontalmente e expõe health checks.
- **Evolutividade:** trocar banco, framework HTTP ou provedor de identidade sem tocar nas regras de negócio.

## 2. Visão de contêineres (C4 — nível 2)

```mermaid
flowchart LR
  user([Usuário]) --> web[grocery-shopping-web<br/>React SPA]
  web -- "login" --> fauth[Firebase Authentication]
  web -- "HTTPS + Bearer ID Token" --> api[grocery-shopping-service<br/>Node.js + Fastify<br/>container stateless]
  api -- "verifica token" --> fauth
  api -- "Admin SDK (gRPC)" --> fs[(Cloud Firestore)]
```

- O frontend autentica no Firebase Auth e envia o **ID Token** em toda requisição.
- A API valida o token e usa o `uid` como `userId` (o usuário que age, dono ou parceiro do carrinho). **O cliente nunca acessa o Firestore direto**: `firestore.rules` nega tudo, e só o backend (Admin SDK) lê e grava.

## 3. Arquitetura Hexagonal + Clean Architecture

```mermaid
flowchart TB
  subgraph inbound[Adapters de entrada — driving]
    http[HTTP / Fastify<br/>routes, auth, validação]
  end
  subgraph core[Núcleo — independente de framework]
    subgraph app[Application]
      uc[Use Cases]
      ports[[Ports<br/>UseCase · ShoppingCartRepository<br/>SpendingQuery · Clock · IdGenerator · InviteCodes]]
    end
    subgraph dom[Domain]
      agg[ShoppingCart aggregate<br/>Product · Money · Quantity]
    end
  end
  subgraph outbound[Adapters de saída — driven]
    fsa[Firestore]
    mem[In-memory]
    sys[SystemClock · UuidGenerator · CryptoInviteCodes]
  end
  main[[main/ — Composition Root]]

  http --> uc
  uc --> agg
  uc --> ports
  fsa -. implementa .-> ports
  mem -. implementa .-> ports
  sys -. implementa .-> ports
  main -. instancia e conecta .-> http & uc & fsa & mem & sys
```

**Regra de dependência:** as setas de código apontam sempre **para dentro**.

| Camada | Pasta | Pode depender de | Não conhece |
|---|---|---|---|
| Domain | `src/domain` | nada | aplicação, HTTP, Firestore |
| Application | `src/application` | domain | HTTP, Firestore, Fastify |
| Adapters | `src/adapters` | application, domain, libs externas | uns aos outros |
| Main | `src/main` | tudo | — (é onde tudo se conecta) |

Mapeamento de conceitos:

- **Ports de entrada (driving):** a interface `UseCase<I, O>`. O HTTP depende dela, não das classes concretas.
- **Ports de saída (driven):** `ShoppingCartRepository`, `SpendingQuery`, `Clock`, `IdGenerator` e `InviteCodes`. A aplicação **define** o contrato e a infraestrutura o **implementa**.
- **Composition Root:** `src/main/container.ts` é o único arquivo que conhece implementações concretas. A injeção de dependências é manual, sem container de IoC, para que tudo fique explícito.

## 4. Modelo de domínio (DDD tático)

```mermaid
classDiagram
  class ShoppingCart {
    <<Aggregate Root>>
    id, ownerId, memberIds, name, shoppingDate
    status: active | completed
    invite: CartInvite | null
    version
    total() Money
    itemCount() number
    addProduct() updateProduct() removeProduct()
    updateDetails() complete()
    createInvite() acceptInvite() removeMember()
  }
  class CartInvite { <<Value Object>> codeHash, expiresAt }
  ShoppingCart *-- "0..1" CartInvite
  class Product {
    <<Entity>>
    id, name, completed
  }
  class Money { <<Value Object>> cents }
  class Quantity { <<Value Object>> value }
  ShoppingCart "1" *-- "0..200" Product
  Product --> Money : price
  Product --> Quantity
```

**Invariantes** (protegidas pela raiz do agregado):

1. Carrinho **finalizado é somente leitura**.
2. Carrinho **vazio não pode ser finalizado**.
3. **Máximo de 200 produtos**, porque o agregado é salvo em um único documento e o Firestore limita documentos a 1 MiB.
4. `total` e `itemCount` são **derivados**. No frontend atual o cliente os informa, o que permite inconsistência.
5. Dinheiro em **centavos inteiros** (`Money`), para evitar `0.1 + 0.2 = 0.30000000000000004`.
6. **No máximo 2 membros** (`MAX_MEMBERS`): dono + parceiro. O dono está sempre em `memberIds` e não pode sair.
7. **Papéis:** qualquer membro vê, edita, marca itens e finaliza. Só o **dono** convida, remove o parceiro e exclui o carrinho (o parceiro pode **sair**). Membro sem o papel recebe `ForbiddenError` (403).
8. **Convite de uso único**, válido por 48 h, só em carrinho ativo. Um convite novo substitui o anterior.

**Por que as regras de papel ficam no agregado, e não no caso de uso ou no HTTP?** Porque são regras de negócio ("só o dono exclui"). O isolamento (quem nem é membro) continua na porta de persistência, como antes: `findById(userId, cartId)` devolve `null` para não membros, e a API responde 404.

**Onde ficam as validações:**
- O **formato** (tipo, campo obrigatório) é validado com zod no adapter HTTP.
- As **regras de negócio** (nome vazio, preço negativo, quantidade inválida) ficam no domínio.

Assim, um futuro adapter (fila, CLI, gRPC) herda as regras sem duplicá-las.

## 5. Modelo de dados no Firestore

```
carts/{cartId}                                                 // coleção RAIZ
{
  ownerId,
  memberIds: [ownerId, partnerId?],                            // campo de ACESSO
  inviteCodeHash: string | null, inviteExpiresAt: Timestamp | null,
  name, status,
  shoppingDate: Timestamp,
  products: [{ id, name, quantity, priceCents, completed }],  // embutidos
  totalCents, itemCount,                                       // desnormalizados
  createdAt, updatedAt, completedAt: Timestamp | null,
  version: number                                              // lock otimista
}
```

| Decisão | Por quê | Trade-off |
|---|---|---|
| Um documento por agregado, com produtos embutidos | Leitura e escrita atômicas em uma única operação. O agregado é a fronteira de consistência. | Limite de 1 MiB: daí a invariante de 200 produtos. |
| Coleção raiz `carts` + `memberIds` (array) | O carrinho pertence a até 2 pessoas. Uma consulta `array-contains` traz próprios e compartilhados de uma vez. | O isolamento deixa de vir do caminho e passa a depender de o repositório sempre filtrar/conferir `memberIds`. Exigiu migração do caminho antigo. |
| Convite achatado (`inviteCodeHash`, `inviteExpiresAt`) dentro do carrinho | Aceitar o convite é uma mutação do agregado, sob o mesmo lock otimista: dois aceites simultâneos não furam o limite de membros. Igualdade num campo usa o índice automático. | Só um convite pendente por carrinho (suficiente para o caso de uso). |
| `totalCents` desnormalizado | Insights leem 2 campos (`select`) sem reidratar agregados. | Precisa ser recalculado em toda gravação, o que o mapper faz. |
| `completedAt` nulo enquanto ativo | O range query de insights já exclui carrinhos ativos. | — |
| Índices compostos `(memberIds CONTAINS, createdAt desc)`, `(memberIds CONTAINS, status, createdAt desc)` e `(memberIds CONTAINS, completedAt)` | `array-contains` combinado com ordenação, igualdade ou range em outro campo exige índice composto. | Precisam ser implantados (`firestore.indexes.json`). O emulador **não** acusa a falta deles. |

### Por que essa modelagem para o compartilhamento (sem banco relacional)

Em um banco relacional, o natural seria uma tabela de junção `cart_members(cart_id, user_id)`. No Firestore não há *joins*, então **modelamos pelos padrões de acesso**, que são três: (1) listar os carrinhos de um usuário, (2) abrir e editar um carrinho, (3) somar os gastos do usuário. Alternativas avaliadas:

| Alternativa | Como funciona | Por que não |
|---|---|---|
| **A. Manter `users/{ownerId}/carts` + documento-ponteiro** `users/{partnerId}/sharedCarts/{cartId}` | O parceiro lê o ponteiro e depois o carrinho do dono. | Listar exige 2 consultas + N leituras e um *merge* em memória (paginação e ordenação ficam frágeis). O ponteiro é um segundo documento a manter consistente. Os insights precisariam de outra consulta. |
| **B. Manter o caminho + *collection group query*** em `memberIds` | Consulta todas as subcoleções `carts` de uma vez. | Abrir um carrinho pelo id exige saber o dono (está no caminho) ou fazer outra consulta. Os índices passam a ser de `COLLECTION_GROUP`, e o caminho "do dono" vira um detalhe enganoso. |
| **C. Duplicar o carrinho para cada membro** | Cada um tem sua cópia. | Duas fontes da verdade: as edições do casal divergem. Quebra a ideia de agregado como fronteira de consistência. |
| **D. Coleção raiz + `memberIds` (escolhida)** | Um documento por carrinho; acesso por `array-contains`. | Migração única do caminho antigo (`scripts/migrate-carts-to-root.ts`) e 3 índices compostos. Escala bem porque o array é minúsculo (≤ 2). |

A opção D mantém **1 leitura** para abrir, **1 consulta** para listar e **1 consulta** para os insights, e o lock otimista continua protegendo as edições simultâneas do casal.

**Concorrência otimista:** `save()` roda numa transação que compara a `version` armazenada com a lida. Se outra requisição gravou antes, lança `ConcurrencyConflictError` e a API responde **409**, e o cliente recarrega e tenta de novo. Isso evita o *lost update* entre dispositivos e, com o compartilhamento, também entre as duas pessoas do casal.

**Migração:** documentos antigos (`users/{ownerId}/carts`) são copiados para `carts` por `npm run migrate:carts`, que roda em dry-run por padrão, é idempotente e só apaga os originais com `--delete-legacy`. Na leitura, um documento sem `memberIds` assume `[ownerId]`.

## 6. API (v1)

Todas as rotas `/v1/*` exigem `Authorization: Bearer <token>`. Os erros seguem a **RFC 9457** (`application/problem+json`).

| Método | Rota | Caso de uso | Sucesso |
|---|---|---|---|
| POST | `/v1/carts` | CreateCart | 201 + `Location` |
| GET | `/v1/carts?status=active\|completed&limit=50` | ListCarts | 200 |
| GET | `/v1/carts/:cartId` | GetCart | 200 |
| PATCH | `/v1/carts/:cartId` | UpdateCart (`name`, `date`) | 200 |
| DELETE | `/v1/carts/:cartId` | DeleteCart | 204 |
| POST | `/v1/carts/:cartId/complete` | CompleteCart | 200 |
| POST | `/v1/carts/:cartId/products` | AddProduct | 201 |
| PATCH | `/v1/carts/:cartId/products/:productId` | UpdateProduct | 200 |
| DELETE | `/v1/carts/:cartId/products/:productId` | RemoveProduct | 200 |
| POST | `/v1/carts/:cartId/invites` | CreateCartInvite (só o dono) | 201 `{ code, expiresAt }` |
| POST | `/v1/cart-invites/accept` (`{ code }`) | AcceptCartInvite | 200 |
| DELETE | `/v1/carts/:cartId/members/:memberId` | RemoveCartMember (dono remove / parceiro sai) | 204 |
| GET | `/v1/insights/spending?months=6` | GetSpendingInsights | 200 |
| GET | `/health/live`, `/health/ready` | — | 200 / 503 |

Todo carrinho devolvido traz `shared` (há parceiro), `role` (`owner` \| `member`, **relativo a quem pede**) e `members: [{ id, role }]`. O frontend usa esses campos para destacar carrinhos compartilhados e decidir o que oferecer (compartilhar, sair, excluir). `GET /v1/carts` lista próprios e compartilhados.

Mapeamento de erros: validação → 400 · sem token → 401 · membro sem o papel necessário (ex.: parceiro tentando excluir) → 403 · inexistente, **de outro usuário** ou convite inválido/expirado → 404 (não revela que o recurso existe) · conflito de versão → 409 · regra de negócio (carrinho cheio, já é membro) → 422 · limite de requisições → 429.

**Por que um convite e não "compartilhar com o e-mail X"?** Consentimento (ninguém é adicionado à revelia), privacidade (a API não recebe nem busca e-mail de terceiros) e segurança (buscar usuário por e-mail permitiria descobrir quem tem conta). O código vai no **corpo** do aceite, não na URL, porque URLs aparecem em logs.

`finalizar` é um endpoint de **ação** (`POST .../complete`) e não um `PATCH status`: a transição tem regras e semântica de negócio próprias.

## 7. SOLID no código

| Princípio | Onde ver |
|---|---|
| **S**ingle Responsibility | Um caso de uso por classe (`src/application/use-cases/*`). Rotas só traduzem HTTP. Mappers só convertem formatos. |
| **O**pen/Closed | Um novo banco significa um novo adapter e uma linha no `container.ts`, sem alterar casos de uso. |
| **L**iskov Substitution | `InMemoryShoppingCartRepository` e `FirestoreShoppingCartRepository` cumprem o mesmo contrato, inclusive o conflito de versão. Os testes usam um e a produção usa o outro. |
| **I**nterface Segregation | `ShoppingCartRepository` (escrita) separado de `SpendingQuery` (leitura). `CartUseCases` e `InsightsUseCases` declaram só o que cada rota usa. |
| **D**ependency Inversion | Os casos de uso dependem de `Clock`, `IdGenerator` e repositórios (abstrações). Quem instancia as implementações é a composition root. |

Padrões usados: Aggregate, Entity, Value Object, Repository, Data Mapper (`cart-snapshot.ts`, `cart-document.ts`), DTO, Factory (`buildHttpServer`, `ShoppingCart.create/restore`), Composition Root, CQRS "leve" e Problem Details.

## 8. Segurança (secure by default)

- **Autenticação:** Firebase ID Token validado a cada requisição (assinatura, expiração, audience). O modo `dev` (`Bearer <user-id>`) **impede o boot** com `NODE_ENV=production` (fail closed).
- **Autorização:** o `userId` vem do token, nunca do corpo da requisição. Todas as portas de persistência exigem o `userId` e só devolvem carrinhos de que ele é membro. A única exceção é `findByInviteCodeHash`: o código do convite é a própria credencial.
- **Convites:** código de 256 bits (CSPRNG, base64url), uso único, expira em 48 h. No banco fica só o **hash SHA-256**, e a resposta que entrega o código vai com `Cache-Control: no-store`. O link circula por mensageiros: trate-o como senha temporária.
- **Credenciais:** *Application Default Credentials*. Em produção no Google Cloud, use a service account anexada ao serviço (Cloud Run ou GKE com Workload Identity), com **menor privilégio** (papel `roles/datastore.user`). **Nunca** coloque uma chave JSON na imagem: `.dockerignore` e `.gitignore` bloqueiam `*service-account*.json`.
  - **Fora do Google Cloud** (ex.: Railway), não existe ADC. Nesse caso, a chave da mesma service account entra como variável secreta `FIREBASE_SERVICE_ACCOUNT_BASE64`. A configuração a valida no boot sem nunca exibir o valor.
  - **Trade-off:** uma chave estática pode vazar e precisa de rotação manual. Por isso o Cloud Run, sem chave, continua sendo o destino preferido.
  - **Fail fast:** no boot, o serviço lê o Firestore uma vez. Sem acesso, ele registra um log `fatal` com a instrução de configuração e não aceita tráfego, em vez de subir e cair na primeira requisição.
- **Banco fechado para clientes:** `firestore.rules` nega todo acesso direto.
- **HTTP:** `helmet` (cabeçalhos de segurança), CORS por allowlist, rate limit por IP, `bodyLimit` de 64 KiB, `Authorization` e `Cookie` mascarados no log, e erros 500 sem detalhes internos.
- **Container:** imagem `alpine` multi-stage, sem devDependencies, usuário `node` (não root), código somente leitura e `read_only` e `no-new-privileges` no perfil `prod` do compose.

## 9. Operação e escalabilidade

- **Stateless:** não há estado em memória entre requisições, então é possível escalar horizontalmente.
- **Health checks:** `/health/live` (liveness) e `/health/ready` (readiness, que consulta o Firestore).
- **Graceful shutdown:** ao receber `SIGTERM`, o serviço para de aceitar conexões, conclui as requisições em andamento e fecha o Firestore. Há um timeout de 10 s.
- **Logs estruturados:** JSON (pino) com `x-request-id` para correlação; em desenvolvimento, saída legível (pino-pretty). O nível sai como texto (`"level":"error"`), não como o número padrão do pino: agregadores como o Railway só reconhecem o texto e, sem ele, classificam um 500 como `info` (`adapters/inbound/http/logger.ts`).
- **Configuração:** validada no boot (zod, fail fast), seguindo o 12-factor (tudo por variável de ambiente).
- **Destino de deploy sugerido:** Cloud Run, na mesma região do Firestore. Escala para zero, tem TLS gerenciado e ADC nativo.

## 10. Limitações conhecidas e próximos passos

- **Fuso horário:** os insights agrupam meses em **UTC**. Compras finalizadas entre 21h e 0h (horário de Brasília) no último dia do mês caem no mês seguinte. Próximo passo: receber o timezone do cliente.
- **Categorias:** a tela de Insights mostra gasto por categoria (hoje com dados mockados), mas `Product` ainda não tem categoria. Isso é uma evolução natural do domínio.
- **Paginação:** a listagem usa `limit` (máximo de 100). Para históricos longos, implementar paginação por cursor (`startAfter`).
- **Observabilidade:** adicionar OpenTelemetry (traces e métricas) e um rastreador de erros.
- **Contrato da API:** gerar OpenAPI a partir dos schemas zod.
- **Compartilhamento:**
  - os membros são identificados só pelo `uid`. Mostrar nome ou foto do parceiro exigiria um diretório de usuários (Firebase Auth `getUser`), com cuidado de LGPD sobre qual dado expor a quem;
  - não há rota para cancelar um convite pendente: gerar um novo invalida o anterior, e ele expira em 48 h;
  - o gasto de um carrinho compartilhado aparece nos insights **dos dois** membros (visão do gasto da casa). Somar os insights de duas pessoas conta essa compra duas vezes.
- **Revogação de token:** `FirebaseTokenVerifier` aceita `checkRevoked=true`, que é mais seguro, mas adiciona latência a cada requisição.
- **Fornecedor (Firebase/GCP):** antes de ir para produção com dados reais, valide com Segurança da Informação e com o DPO o DPA, os subprocessadores, a **região dos dados** (por exemplo `southamerica-east1`) e a política de retenção.
