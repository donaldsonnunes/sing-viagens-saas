/**
 * Especificação OpenAPI 3.1.0 das APIs de Integração Externa (Partner API v1)
 * da Sing Viagens e Turismo.
 */
export function buildSingOpenApiSpec(baseUrl: string = "https://www.singviagens.com.br") {
  const cleanBase = baseUrl.replace(/\/+$/, "");

  return {
    openapi: "3.1.0",
    info: {
      title: "Sing Viagens — Partner API v1",
      version: "1.0.0",
      description:
        "API REST autenticada da Sing Viagens para integração de sistemas externos (CRMs, agências parceiras, plataformas de eventos e grupos corporativos).\n\n" +
        "### Recursos principais\n" +
        "- **Cadastro em Lote de Integrantes & Administrador do Grupo** (`POST /api/v1/users/batch`): recebe vários integrantes de uma viagem/evento, valida obrigatoriamente **celular/WhatsApp (`phone`)** para todos (necessário para envio dos dados da passagem aérea de cada integrante), marca `createdViaApi: true` e envia automaticamente e-mail com link seguro (72h) ao administrador titular para definir senha ou vincular Google / ID Apple.\n" +
        "- **Passageiros Frequentes** (`GET/POST /api/v1/users/{email}/passengers`): consulta e inclui passageiros frequentes adicionais vinculados à conta do titular (com deduplicação idempotente por CPF e `phone` obrigatório).\n" +
        "- **Pesquisa Automática de Voos + Envio no WhatsApp** (`POST /api/v1/flights/search`): executa a busca de passagens aéreas em tempo real, grava no histórico com `createdViaApi: true` e dispara automaticamente os valores encontrados para o WhatsApp do administrador.\n\n" +
        "### Chaves de Identificação (Idempotência)\n" +
        "- **Conta do Administrador Titular (`users`)**: chave única = **`email`** (normalizado em minúsculas) com validação de **unicidade de CPF** (se o CPF já estiver em outra conta, retorna `409 Conflict`). Caso o administrador já exista no lote, ele **NÃO é recriado** nem recebe novo e-mail de onboarding — a API verifica apenas os integrantes faltantes.\n" +
        "- **Passageiros Frequentes (`frequent_passengers`)**: chave única = **`adminEmail + cpf`** (11 dígitos). Passageiros cujo CPF já exista na carteira do administrador **NÃO são recriados** (`status: EXISTING`); apenas os faltantes são criados (`status: CREATED`).\n\n" +
        "### Segurança\n" +
        "Todas as rotas `/api/v1/*` exigem uma chave de API (`sk_sing_...`) gerada no Painel Admin (`/admin` → Seção 11) e enviada no header **`x-sing-api-key`** ou **`Authorization: Bearer <chave>`**. As chaves são armazenadas apenas como hash **SHA-256**, possuem escopos granulares (`users:write`, `passengers:write`, `flights:search`) e proteção contra abuso via **Rate Limiting** por minuto (HTTP 429).",
      contact: {
        name: "Sing Viagens e Turismo — Engenharia & Integrações",
        url: cleanBase,
        email: "contato@singviagens.com.br",
      },
    },
    servers: [
      {
        url: cleanBase,
        description: cleanBase.includes("localhost")
          ? "Servidor Local (Desenvolvimento)"
          : "Servidor Principal (Produção)",
      },
      ...(cleanBase !== "https://www.singviagens.com.br"
        ? [
            {
              url: "https://www.singviagens.com.br",
              description: "Produção — Sing Viagens",
            },
          ]
        : []),
    ],
    tags: [
      {
        name: "Sistema",
        description: "Verificação de autenticação, escopos e saúde da API.",
      },
      {
        name: "Usuários & Passageiros",
        description:
          "Cadastro em lote de integrantes com administrador titular, flag createdViaApi, onboarding por e-mail e gestão de passageiros frequentes.",
      },
      {
        name: "Pesquisa de Voos",
        description:
          "Cotação automatizada de passagens aéreas (ida ou ida+volta) com envio automático dos valores no WhatsApp do administrador.",
      },
    ],
    security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "x-sing-api-key",
          description:
            "Chave de integração gerada no Painel Admin da Sing Viagens (formato `sk_sing_...`).",
        },
        BearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "API Key",
          description:
            "Alternativa via header `Authorization: Bearer sk_sing_...`.",
        },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error", "message"],
          properties: {
            error: {
              type: "string",
              example: "VALIDATION_ERROR",
            },
            message: {
              type: "string",
              example: "Descrição legível do erro ocorrido.",
            },
            details: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  index: { type: "integer", example: 0 },
                  field: { type: "string", example: "phone" },
                  message: { type: "string" },
                },
              },
            },
          },
        },
        BatchMemberInput: {
          type: "object",
          required: ["firstName", "lastName", "birthDate", "cpf", "phone"],
          properties: {
            firstName: {
              type: "string",
              description: "Primeiro nome conforme documento oficial.",
              example: "Carlos",
            },
            lastName: {
              type: "string",
              description: "Sobrenome completo conforme documento oficial.",
              example: "Mendes",
            },
            birthDate: {
              type: "string",
              format: "date",
              description: "Data de nascimento no formato YYYY-MM-DD.",
              example: "1988-05-14",
            },
            cpf: {
              type: "string",
              description: "CPF válido (com ou sem pontuação).",
              example: "52998224725",
            },
            phone: {
              type: "string",
              description:
                "**OBRIGATÓRIO para todos os integrantes.** Celular/WhatsApp com DDD (10 a 15 dígitos) usado para enviar os dados e localizador da passagem aérea individualmente via WhatsApp.",
              example: "11988887777",
            },
            email: {
              type: "string",
              format: "email",
              description:
                "Obrigatório para o integrante marcado com `isGroupAdmin: true` (receberá o link de ativação da conta). Opcional para demais integrantes.",
              example: "carlos.mendes@empresa.com.br",
            },
            passport: {
              type: "string",
              description: "Número do passaporte (opcional; obrigatório para voos internacionais).",
              example: "FP892341",
            },
            passportExpiry: {
              type: "string",
              format: "date",
              description:
                "Data de validade do passaporte (YYYY-MM-DD). Obrigatória sempre que `passport` for informado.",
              example: "2031-08-20",
            },
            isGroupAdmin: {
              type: "boolean",
              default: false,
              description:
                "Exatamente **1 integrante** por lote deve ter `isGroupAdmin: true`. Ele será criado como titular do grupo (`role: CUSTOMER`), receberá o e-mail de ativação (senha ou Google/Apple) e todos os integrantes ficarão salvos em seus Passageiros Frequentes.",
            },
          },
        },
        BatchUsersRequest: {
          type: "object",
          required: ["members"],
          properties: {
            externalSource: {
              type: "string",
              description: "Identificador do sistema de origem (gravado em `external_source`).",
              example: "crm_eventos_sp",
            },
            sendOnboardingEmail: {
              type: "boolean",
              default: true,
              description:
                "Quando `true`, dispara automaticamente o e-mail (e webhook WhatsApp, se configurado) com o link de ativação de 72h ao administrador do grupo.",
            },
            members: {
              type: "array",
              minItems: 1,
              maxItems: 50,
              description:
                "Lista de integrantes do grupo (1 a 50). Exatamente 1 deve ter `isGroupAdmin: true` e todos devem informar `phone`.",
              items: {
                $ref: "#/components/schemas/BatchMemberInput",
              },
            },
          },
        },
        FlightSearchRequest: {
          type: "object",
          required: ["adminEmail", "passengerCpfs", "origin", "destination", "departureDate"],
          properties: {
            adminEmail: {
              type: "string",
              format: "email",
              description:
                "**OBRIGATÓRIO.** E-mail do administrador titular já cadastrado na Sing Viagens (chave única da conta). Também aceita alias `accountEmail`.",
              example: "carlos.mendes@empresa.com.br",
            },
            passengerCpfs: {
              type: "array",
              minItems: 1,
              maxItems: 9,
              description:
                "**OBRIGATÓRIO.** Lista de CPFs dos passageiros (1 a 9) previamente cadastrados na carteira deste administrador. A API valida que todos existem e calcula automaticamente Adultos (12+), Crianças (2–11) e Bebês (0–1) pela data de nascimento na data do voo.",
              items: {
                type: "string",
                example: "52998224725",
              },
              example: ["52998224725", "11144477735"],
            },
            origin: {
              type: "string",
              minLength: 3,
              maxLength: 3,
              description: "Código IATA de 3 letras do aeroporto de origem.",
              example: "GRU",
            },
            destination: {
              type: "string",
              minLength: 3,
              maxLength: 3,
              description: "Código IATA de 3 letras do aeroporto de destino.",
              example: "REC",
            },
            departureDate: {
              type: "string",
              format: "date",
              description: "Data da ida no formato YYYY-MM-DD.",
              example: "2027-02-17",
            },
            returnDate: {
              type: "string",
              format: "date",
              description:
                "Data da volta no formato YYYY-MM-DD. Obrigatória quando `tripType` for `ROUND_TRIP`.",
              example: "2027-02-22",
            },
            tripType: {
              type: "string",
              enum: ["ROUND_TRIP", "ONE_WAY"],
              default: "ROUND_TRIP",
            },
            cabinClass: {
              type: "string",
              enum: ["ECONOMY", "PREMIUM_ECONOMY", "BUSINESS"],
              default: "ECONOMY",
            },
            adminWhatsapp: {
              type: "string",
              description:
                "WhatsApp alternativo de destino para receber o resumo da cotação (opcional; se omitido, usa automaticamente o celular cadastrado na conta `adminEmail`).",
              example: "11988887777",
            },
            sendWhatsapp: {
              type: "boolean",
              default: true,
              description:
                "Quando `true`, dispara os valores encontrados no WhatsApp do administrador via webhook e retorna também `formattedMessage` e `whatsappDeepLink`.",
            },
            allowLiveCreditSpend: {
              type: "boolean",
              default: true,
              description:
                "Permite consultar tarifas ao vivo caso o trecho ainda não esteja em cache.",
            },
            externalSource: {
              type: "string",
              example: "crm_eventos_sp",
            },
          },
        },
        FlightOfferSummary: {
          type: "object",
          properties: {
            id: { type: "string" },
            airline: { type: "string", example: "GOL Linhas Aéreas" },
            flightNumber: { type: "string", example: "G3 1817" },
            departureAirport: { type: "string", example: "GRU" },
            arrivalAirport: { type: "string", example: "REC" },
            departureTime: { type: "string", example: "10:40" },
            arrivalTime: { type: "string", example: "13:55" },
            durationLabel: { type: "string", example: "3h 15m" },
            stops: { type: "integer", example: 0 },
            availableSeats: { type: ["integer", "null"], example: 6 },
            baggageIncluded: { type: "string", example: "Mão 10kg + Bolsa" },
            singPerPax: { type: "number", example: 420 },
            singTotal: { type: "number", example: 840 },
            airlineDirectTotal: { type: "number", example: 1180 },
            savingsTotal: { type: "number", example: 340 },
          },
        },
      },
    },
    paths: {
      "/api/v1/health": {
        get: {
          tags: ["Sistema"],
          summary: "Verifica autenticação e escopos da chave de API",
          description:
            "Endpoint rápido para validar se a chave `sk_sing_...` está ativa, seus escopos e seu limite de taxa por minuto.",
          responses: {
            "200": {
              description: "Chave autenticada com sucesso.",
              content: {
                "application/json": {
                  example: {
                    ok: true,
                    service: "Sing Viagens Partner API",
                    version: "1.0.0",
                    authenticatedAs: {
                      keyId: "key-1796600000-a1b2c3",
                      keyName: "ERP Corporativo Parceiro",
                      keyPrefix: "sk_sing_4f8b9a1c",
                      scopes: ["users:write", "passengers:write", "flights:search"],
                      rateLimitPerMin: 60,
                    },
                    serverTime: "2026-12-06T22:30:00.000Z",
                  },
                },
              },
            },
            "401": {
              description: "Chave de API ausente, inválida ou revogada.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
          },
        },
      },
      "/api/v1/users/batch": {
        post: {
          tags: ["Usuários & Passageiros"],
          summary:
            "Cadastra grupo de integrantes (1 administrador titular + passageiros frequentes)",
          description:
            "Recebe de 1 a 50 integrantes em uma única chamada. Exige **escopo `users:write`**.\n\n" +
            "**Regras obrigatórias:**\n" +
            "1. Exatamente **1 integrante** deve possuir `isGroupAdmin: true` e um `email` válido.\n" +
            "2. **Todos os integrantes** devem informar `phone` (celular/WhatsApp válido) para que a Sing Viagens envie os dados e localizador da passagem aérea individualmente no WhatsApp de cada viajante.\n" +
            "3. A conta e os passageiros são marcados com `createdViaApi: true`.\n" +
            "4. Um e-mail automático com link seguro válido por **72 horas** (`/conta?onboarding_token=...`) é enviado apenas quando o administrador é criado pela primeira vez.\n" +
            "5. **Comportamento idempotente (sem recriação)**: se o administrador (chave `email`) já existir, ele **NÃO é recriado** (`adminStatus: EXISTING`); a API verifica todos os integrantes pela chave **`adminEmail + cpf`** e cria **somente os que faltarem** (`status: CREATED`, preservando os `EXISTING`).",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/BatchUsersRequest" },
                example: {
                  externalSource: "portal_eventos_2027",
                  sendOnboardingEmail: true,
                  members: [
                    {
                      firstName: "Carlos",
                      lastName: "Mendes",
                      birthDate: "1988-05-14",
                      cpf: "52998224725",
                      phone: "11988887777",
                      email: "carlos.mendes@empresa.com.br",
                      isGroupAdmin: true,
                    },
                    {
                      firstName: "Ana",
                      lastName: "Oliveira",
                      birthDate: "1991-09-22",
                      cpf: "11144477735",
                      phone: "11977776666",
                      email: "ana.oliveira@empresa.com.br",
                      passport: "FP992211",
                      passportExpiry: "2031-10-10",
                      isGroupAdmin: false,
                    },
                  ],
                },
              },
            },
          },
          responses: {
            "201": {
              description: "Grupo cadastrado e convite de ativação gerado com sucesso.",
              content: {
                "application/json": {
                  example: {
                    ok: true,
                    createdViaApi: true,
                    externalSource: "portal_eventos_2027",
                    isExistingAccount: false,
                    adminUser: {
                      id: "usr-api-1796600123-ab12",
                      name: "Carlos Mendes",
                      email: "carlos.mendes@empresa.com.br",
                      phone: "5511988887777",
                      role: "CUSTOMER",
                      createdViaApi: true,
                    },
                    onboarding: {
                      onboardingUrl:
                        "https://www.singviagens.com.br/conta?onboarding_token=...",
                      expiresAt: "2026-12-09T22:30:00.000Z",
                      methodsAllowed: ["PASSWORD", "GOOGLE", "APPLE"],
                      emailSent: true,
                      whatsappSent: true,
                      whatsappDeepLink: "https://wa.me/5511988887777?text=...",
                    },
                    passengersSavedCount: 2,
                    passengers: [
                      {
                        id: "pax-api-...",
                        fullName: "Carlos Mendes",
                        cpf: "529.982.247-25",
                        phone: "5511988887777",
                        isGroupAdmin: true,
                        createdViaApi: true,
                      },
                    ],
                  },
                },
              },
            },
            "400": {
              description:
                "Erro de validação (ex.: telefone ausente, CPF inválido, 0 ou mais de 1 administrador no lote).",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": {
              description: "Chave de API ausente ou inválida.",
            },
            "403": {
              description: "Chave de API sem escopo `users:write`.",
            },
            "409": {
              description:
                "Conflito: o CPF do administrador já está vinculado a outra conta de e-mail.",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "429": {
              description: "Limite de requisições por minuto excedido.",
            },
          },
        },
      },
      "/api/v1/users/{email}/passengers": {
        get: {
          tags: ["Usuários & Passageiros"],
          summary: "Lista os passageiros frequentes de uma conta",
          description: "Exige **escopo `passengers:write`**.",
          parameters: [
            {
              name: "email",
              in: "path",
              required: true,
              description: "E-mail do titular da conta.",
              schema: { type: "string", format: "email" },
              example: "carlos.mendes@empresa.com.br",
            },
          ],
          responses: {
            "200": {
              description: "Lista de passageiros frequentes retornada com sucesso.",
            },
            "400": { description: "E-mail inválido." },
            "401": { description: "Chave de API inválida." },
          },
        },
        post: {
          tags: ["Usuários & Passageiros"],
          summary: "Adiciona ou atualiza passageiros frequentes em uma conta",
          description:
            "Exige **escopo `passengers:write`**. Todos os passageiros devem informar `phone` (celular/WhatsApp obrigatório) e são marcados com `createdViaApi: true`.",
          parameters: [
            {
              name: "email",
              in: "path",
              required: true,
              description: "E-mail do administrador titular da conta.",
              schema: { type: "string", format: "email" },
              example: "carlos.mendes@empresa.com.br",
            },
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["passengers"],
                  properties: {
                    externalSource: { type: "string", example: "portal_eventos_2027" },
                    passengers: {
                      type: "array",
                      minItems: 1,
                      maxItems: 50,
                      items: { $ref: "#/components/schemas/BatchMemberInput" },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "201": { description: "Passageiros salvos com sucesso." },
            "400": {
              description: "Erro de validação (ex.: `phone` ausente ou CPF inválido).",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": { description: "Chave de API inválida." },
            "403": { description: "Chave sem escopo `passengers:write`." },
          },
        },
      },
      "/api/v1/flights/search": {
        post: {
          tags: ["Pesquisa de Voos"],
          summary:
            "Executa pesquisa automática de passagens aéreas e envia valores no WhatsApp do administrador",
          description:
            "Exige **escopo `flights:search`**.\n\n" +
            "**Pré-requisitos obrigatórios:**\n" +
            "1. Informar **`adminEmail`** de um administrador já cadastrado (chave `email`).\n" +
            "2. Informar **`passengerCpfs`** (lista de 1 a 9 CPFs de passageiros previamente cadastrados na carteira desse administrador). A composição de **Adultos / Crianças / Bebês** é calculada automaticamente pela data de nascimento de cada CPF na data do embarque.\n\n" +
            "Realiza a busca de voos de Ida (e Volta, quando `tripType: ROUND_TRIP`) com preços separados por trecho (`priceScope: PER_LEG`), grava no histórico de pesquisas com `createdViaApi: true` e dispara automaticamente o resumo formatado com os melhores valores e economia para o **WhatsApp do administrador**.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/FlightSearchRequest" },
              },
            },
          },
          responses: {
            "200": {
              description: "Pesquisa executada e resumo enviado ao WhatsApp.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean", example: true },
                      searchId: { type: "string", example: "sch-api-1796600999" },
                      createdViaApi: { type: "boolean", example: true },
                      priceScope: { type: "string", example: "PER_LEG" },
                      searchUrl: { type: "string" },
                      summary: {
                        type: "object",
                        properties: {
                          outboundOptionsCount: { type: "integer" },
                          returnOptionsCount: { type: "integer" },
                          bestCombinedSingTotal: { type: "number" },
                          bestCombinedAirlineDirectTotal: { type: "number" },
                          bestCombinedSavingsTotal: { type: "number" },
                          cacheHit: { type: "boolean" },
                        },
                      },
                      outboundOffers: {
                        type: "array",
                        items: { $ref: "#/components/schemas/FlightOfferSummary" },
                      },
                      returnOffers: {
                        type: "array",
                        items: { $ref: "#/components/schemas/FlightOfferSummary" },
                      },
                      whatsappDispatch: {
                        type: "object",
                        properties: {
                          whatsappSent: { type: "boolean" },
                          targetPhone: { type: "string", example: "5511988887777" },
                          formattedMessage: { type: "string" },
                          whatsappDeepLink: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
            "400": {
              description: "Parâmetros de busca inválidos (ex.: IATA ou datas inválidas).",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ErrorResponse" },
                },
              },
            },
            "401": { description: "Chave de API ausente ou inválida." },
            "403": { description: "Chave sem escopo `flights:search`." },
            "429": { description: "Rate limit por minuto excedido." },
          },
        },
      },
    },
  };
}
