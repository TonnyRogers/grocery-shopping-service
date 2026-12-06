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

**Requisitos não funcionais**

- **Segurança:** cada usuário só acessa os próprios dados; autenticação obrigatória.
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
- A API valida o token e usa o `uid` como `ownerId`. **O cliente nunca acessa o Firestore direto**: `firestore.rules` nega tudo, e só o backend (Admin SDK) lê e grava.

## 3. Arquitetura Hexagonal + Clean Architecture

```mermaid
flowchart TB
  subgraph inbound[Adapters de entrada — driving]
    http[HTTP / Fastify<br/>routes, auth, validação]
  end
  subgraph core[Núcleo — independente de framework]
    subgraph app[Application]
      uc[Use Cases]
      ports[[Ports<br/>UseCase · ShoppingCartRepository<br/>SpendingQuery · Clock · IdGenerator]]
    end
    subgraph dom[Domain]
      agg[ShoppingCart aggregate<br/>Product · Money · Quantity]
    end
  end
  subgraph outbound[Adapters de saída — driven]
    fsa[Firestore]
    mem[In-memory]
    sys[SystemClock · UuidGenerator]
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
- **Ports de saída (driven):** `ShoppingCartRepository`, `SpendingQuery`, `Clock` e `IdGenerator`. A aplicação **define** o contrato e a infraestrutura o **implementa**.
- **Composition Root:** `src/main/container.ts` é o único arquivo que conhece implementações concretas. A injeção de dependências é manual, sem container de IoC, para que tudo fique explícito.

## 4. Modelo de domínio (DDD tático)

```mermaid
classDiagram
  class ShoppingCart {
    <<Aggregate Root>>
    id, ownerId, name, shoppingDate
    status: active | completed
    version
    total() Money
    itemCount() number
    addProduct() updateProduct() removeProduct()
    updateDetails() complete()
  }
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

**Onde ficam as validações:**
- O **formato** (tipo, campo obrigatório) é validado com zod no adapter HTTP.
- As **regras de negócio** (nome vazio, preço negativo, quantidade inválida) ficam no domínio.

Assim, um futuro adapter (fila, CLI, gRPC) herda as regras sem duplicá-las.

## 5. Modelo de dados no Firestore

```
users/{ownerId}/carts/{cartId}
{
  ownerId, name, status,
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
| Subcoleção por usuário | Isolamento natural, e as consultas nunca esquecem o filtro de dono. | Consultas entre usuários exigem *collection group query*. |
| `totalCents` desnormalizado | Insights leem 2 campos (`select`) sem reidratar agregados. | Precisa ser recalculado em toda gravação, o que o mapper faz. |
| `completedAt` nulo enquanto ativo | O range query de insights já exclui carrinhos ativos e dispensa índice composto. | — |
| Índice composto `(status, createdAt desc)` | Listagem filtrada por status e ordenada. | Precisa ser implantado (`firestore.indexes.json`). |

**Concorrência otimista:** `save()` roda numa transação que compara a `version` armazenada com a lida. Se outra requisição gravou antes, lança `ConcurrencyConflictError` e a API responde **409**, e o cliente recarrega e tenta de novo. Isso evita o *lost update* entre dispositivos.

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
| GET | `/v1/insights/spending?months=6` | GetSpendingInsights | 200 |
| GET | `/health/live`, `/health/ready` | — | 200 / 503 |

Mapeamento de erros: validação → 400 · sem token → 401 · inexistente **ou de outro usuário** → 404 (não revela que o recurso existe) · conflito de versão → 409 · regra de negócio → 422 · limite de requisições → 429.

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
- **Autorização:** o `ownerId` vem do token, nunca do corpo da requisição. Todas as portas de persistência exigem o `ownerId`.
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
- **Logs estruturados:** JSON (pino) com `x-request-id` para correlação; em desenvolvimento, saída legível (pino-pretty).
- **Configuração:** validada no boot (zod, fail fast), seguindo o 12-factor (tudo por variável de ambiente).
- **Destino de deploy sugerido:** Cloud Run, na mesma região do Firestore. Escala para zero, tem TLS gerenciado e ADC nativo.

## 10. Limitações conhecidas e próximos passos

- **Fuso horário:** os insights agrupam meses em **UTC**. Compras finalizadas entre 21h e 0h (horário de Brasília) no último dia do mês caem no mês seguinte. Próximo passo: receber o timezone do cliente.
- **Categorias:** a tela de Insights mostra gasto por categoria (hoje com dados mockados), mas `Product` ainda não tem categoria. Isso é uma evolução natural do domínio.
- **Paginação:** a listagem usa `limit` (máximo de 100). Para históricos longos, implementar paginação por cursor (`startAfter`).
- **Observabilidade:** adicionar OpenTelemetry (traces e métricas) e um rastreador de erros.
- **Contrato da API:** gerar OpenAPI a partir dos schemas zod.
- **Revogação de token:** `FirebaseTokenVerifier` aceita `checkRevoked=true`, que é mais seguro, mas adiciona latência a cada requisição.
- **Fornecedor (Firebase/GCP):** antes de ir para produção com dados reais, valide com Segurança da Informação e com o DPO o DPA, os subprocessadores, a **região dos dados** (por exemplo `southamerica-east1`) e a política de retenção.
