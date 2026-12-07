# grocery-shopping-service

Backend do **Grocery Shopping** (frontend: `../grocery-shopping-web`). Projeto de estudo do MBA *Full Cycle Architecture*. Aplica **Arquitetura Hexagonal + Clean Architecture**, **DDD tático** e **SOLID**, com Node.js, TypeScript, Fastify e Cloud Firestore.

O system design completo, com diagramas, decisões e trade-offs, está em [docs/architecture.md](docs/architecture.md).

## Estrutura

```
src/
├── domain/                  # Regras de negócio puras (zero dependências)
│   ├── cart/                #   ShoppingCart (aggregate root), Product (entity)
│   └── shared/              #   Money, Quantity (value objects), erros, guards
├── application/             # Casos de uso + portas (interfaces)
│   ├── ports/               #   UseCase (entrada) · Repository, SpendingQuery, Clock, IdGenerator, InviteCodes (saída)
│   ├── use-cases/           #   Um caso de uso por classe
│   └── dtos/                #   Contrato de saída (nunca expõe entidades)
├── adapters/
│   ├── inbound/http/        # Fastify: rotas, auth, validação (zod), Problem Details
│   └── outbound/            # Firestore, in-memory, relógio, UUID, códigos de convite
└── main/                    # Composition root: config, DI, bootstrap
scripts/                     # Tarefas operacionais pontuais (migração de dados)
tests/
├── unit/                    # Domínio e casos de uso (rápidos, sem I/O)
└── integration/             # API HTTP (in-memory) e adapters Firestore (emulador)
```

## Como rodar

### Com Docker (recomendado)

Sobe a API com hot reload e o emulador do Firestore. Nenhum dado vai para a nuvem.

```bash
docker compose up --build
curl localhost:3333/health/ready
```

Para simular a **imagem de produção** localmente:

```bash
docker compose --profile prod up --build api-prod   # porta 3334
```

### Sem Docker

Requer Node.js 22 ou superior (recomendado: 24, veja `.nvmrc`) e Java 11 ou superior para o emulador.

```bash
npm install
cp .env.example .env   # o `npm run dev` carrega o .env automaticamente (se existir)

# opção A: sem banco (persistência em memória)
PERSISTENCE_DRIVER=memory AUTH_PROVIDER=dev npm run dev

# opção B: com emulador do Firestore
npx firebase emulators:start --only firestore --project demo-grocery   # terminal 1
FIRESTORE_EMULATOR_HOST=localhost:8081 FIREBASE_PROJECT_ID=demo-grocery AUTH_PROVIDER=dev CORS_ORIGINS=http://localhost:8080 npm run dev  # terminal 2
```

> Portas locais: API **3333**, emulador do Firestore **8081**, frontend (vite) **8080**.

### Com o frontend (`../grocery-shopping-web`)

1. Suba a API (Docker ou `npm run dev`) com `AUTH_PROVIDER=dev` e `CORS_ORIGINS=http://localhost:8080`.
2. No frontend, crie `.env.local` com `VITE_API_URL=http://localhost:3333` e `VITE_AUTH_MODE=dev`, e rode `npm run dev`.
3. Abra http://localhost:8080. O usuário fictício `usuario-dev` já entra logado.

Para testar o **login real** (Google), use o mesmo projeto Firebase nos dois lados: no backend, `AUTH_PROVIDER=firebase` e `FIREBASE_PROJECT_ID=<projeto>`; no frontend, `VITE_AUTH_MODE=firebase` e as variáveis `VITE_FIREBASE_*`. O Firestore pode continuar no emulador.

### Experimentando a API

Em modo `AUTH_PROVIDER=dev`, o token é o próprio id do usuário (dado fictício):

```bash
TOKEN="Bearer usuario-ficticio-1"

curl -X POST localhost:3333/v1/carts -H "authorization: $TOKEN" \
  -H 'content-type: application/json' -d '{"name":"Feira da semana","date":"2026-12-07"}'

curl -X POST localhost:3333/v1/carts/<cartId>/products -H "authorization: $TOKEN" \
  -H 'content-type: application/json' -d '{"name":"Café","quantity":2,"price":18.9}'

curl -X POST localhost:3333/v1/carts/<cartId>/complete -H "authorization: $TOKEN"
curl localhost:3333/v1/insights/spending?months=6 -H "authorization: $TOKEN"
```

Compartilhando um carrinho com um segundo usuário fictício:

```bash
# o dono gera o convite (o código só aparece nesta resposta)
curl -X POST localhost:3333/v1/carts/<cartId>/invites -H "authorization: $TOKEN"

# o parceiro aceita e passa a ver/editar o carrinho
curl -X POST localhost:3333/v1/cart-invites/accept -H "authorization: Bearer usuario-ficticio-2" \
  -H 'content-type: application/json' -d '{"code":"<code>"}'
```

A lista completa de rotas está em [docs/architecture.md#6-api-v1](docs/architecture.md#6-api-v1).

## Scripts

| Script | O que faz |
|---|---|
| `npm run dev` | API com hot reload (tsx watch); carrega `.env` se existir. Variáveis já definidas no ambiente têm prioridade. |
| `npm run build` / `npm start` | Compila para `dist/` e executa |
| `npm test` | Testes unitários e de integração HTTP |
| `npm run test:firestore` | Testes dos adapters Firestore (sobe e derruba o emulador) |
| `npm run typecheck` / `npm run lint` | Checagem de tipos e lint |
| `npm run migrate:carts` | Migração única `users/{ownerId}/carts` → `carts` (dry-run por padrão; veja o checklist de produção) |

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` / `HOST` | `3333` / `0.0.0.0` | Endereço HTTP |
| `LOG_LEVEL` | `info` | Nível do pino |
| `PERSISTENCE_DRIVER` | `firestore` | `firestore` \| `memory` (proibido em produção) |
| `AUTH_PROVIDER` | `firebase` | `firebase` \| `dev` (proibido em produção) |
| `FIREBASE_PROJECT_ID` | — | Obrigatório com Firestore ou Firebase Auth |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | — | **Segredo.** JSON da service account em base64. Só para hosts fora do Google Cloud (ex.: Railway); sem ela, usa ADC. O `project_id` precisa ser igual a `FIREBASE_PROJECT_ID`. |
| `FIRESTORE_EMULATOR_HOST` | — | Ex.: `localhost:8081`. Se definida, usa o emulador. |
| `CORS_ORIGINS` | *(vazio = bloqueia)* | Allowlist separada por vírgula |
| `RATE_LIMIT_MAX` | `100` | Requisições por minuto por IP |
| `TRUST_PROXY` | `false` | `true` atrás de load balancer (IP real no rate limit) |

## Produção (checklist)

1. Construa a imagem com `docker build --target production -t grocery-shopping-service .`.
2. Faça o deploy, por exemplo no Cloud Run, na mesma região do Firestore, com `TRUST_PROXY=true`.
3. Use uma service account dedicada com `roles/datastore.user` (menor privilégio). A verificação do token do Firebase Auth não precisa de papel extra.
   - **No Google Cloud** (Cloud Run/GKE): anexe a service account ao serviço. As credenciais vêm por ADC, sem chave. É a opção preferida.
   - **Fora do Google Cloud** (ex.: Railway): crie uma chave JSON para essa service account e grave-a como variável **secreta**, já em base64. Depois apague o arquivo local.
     ```bash
     base64 -w0 chave.json   # cole a saída em FIREBASE_SERVICE_ACCOUNT_BASE64 no painel do host
     shred -u chave.json
     ```
     Rotacione a chave periodicamente e revogue as antigas em *IAM → Service accounts → Keys*.
   - **Nunca** coloque a chave na imagem, no repositório ou em logs.
   - Sem credencial válida, o serviço **não sobe**: ele registra um log `fatal` explicando o que configurar e encerra antes de aceitar tráfego.
4. Implante as regras e os índices com `npx firebase deploy --only firestore:rules,firestore:indexes --project <seu-projeto>`. Espere os índices ficarem prontos (console do Firebase) antes de subir a API: sem eles, listagem e insights falham.
5. **Se já há carrinhos gravados no caminho antigo** (`users/{ownerId}/carts`), migre-os para a coleção `carts`. A exclusão dos originais é destrutiva: faça backup (`gcloud firestore export`), registre em chamado e tenha aprovação antes da etapa 3.
   ```bash
   FIREBASE_PROJECT_ID=<projeto> npm run migrate:carts                                  # 1. dry-run: só conta
   FIREBASE_PROJECT_ID=<projeto> npm run migrate:carts -- --apply                       # 2. copia (idempotente)
   FIREBASE_PROJECT_ID=<projeto> npm run migrate:carts -- --apply --delete-legacy       # 3. após validar a API
   ```
   Rode a etapa 2 logo antes do deploy da nova versão: carrinhos gravados pela versão antiga depois da cópia não aparecem na nova até uma nova execução.
6. Configure `CORS_ORIGINS` com o domínio do frontend.
7. Valide o fornecedor (DPA, região dos dados, retenção) com Segurança da Informação e o DPO antes de usar dados reais.
