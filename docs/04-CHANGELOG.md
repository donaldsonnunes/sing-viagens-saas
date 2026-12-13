# Changelog Oficial — Sing Viagens e Turismo (SaaS)

Todas as alterações sistêmicas, evoluções de escopo, regras de negócio e atualizações visuais são registradas neste documento.

---

## [5.3.0] — 2026-12-13
### Adicionado (Consolidadoras B2B — PassHub + Hotéis + Comparativo Milhas vs. Consolidadora)
- **Migration Aditiva (`20261213133000_v5_3_0_consolidators_and_hotels.sql` + rollback)**:
  - Nova tabela `travel_consolidators` (com RLS) já semeada com **PassHub (Consolidadora B2B)** para `AIR`, `HOTEL`, `CAR_RENTAL` (Mobility) e `REGULAR_BUS` (Buser).
  - Nova tabela `hotel_quotes` (com RLS) vinculada a `logistics_plans` + ampliação da memória preditiva `venue_logistics_history` com `hotel_name`, `hotel_consolidator_name`, `hotel_nightly_brl` e `air_source_channel`.
- **Motor & Adaptador Plugável (`src/lib/logistics/consolidatorAdapter.ts` + `/api/logistics/consolidators`)**:
  - `compareAirChannels()`: compara automaticamente **Milhas Sing** vs. **Consolidadora (PassHub)** vs. **Tarifa Direta**, destacando o canal vencedor e a economia real.
  - `computeHotelQuoteCost()`: calcula quartos × noites × diária + taxas com validação de validade (`validUntil`) e bloqueio de preço zero.
  - `getPasshubAdapterStatus()`: opera em modo híbrido imediato e ativa automaticamente para `API_LIVE` quando `PASSHUB_API_BASE_URL` e `PASSHUB_API_KEY` forem configuradas na Vercel.
- **Interface Unificada em `/admin/logistica`**:
  - Etapa 3: seletor de canal/consolidadora (**PassHub**) e banner automático **Milhas vs. PassHub**.
  - Etapa 4: novo bloco **Hospedagem / Hotéis (PassHub ou Direto)** com atalhos 1-clique dos **hotéis já usados naquela casa de show**.
  - Modal de Gestão: 3ª aba **Consolidadoras / PassHub** para status da API e cadastro de novas consolidadoras (RexturAdvance, Sakura, Confiança, etc.).

---

## [5.2.0] — 2026-12-13
### Adicionado (Integração `/servicos/viagens-corporativas-e-grupos` + Inteligência Preditiva por Casa de Show)
- **Vínculo Direto com `/servicos/viagens-corporativas-e-grupos` (`v5.1.0`)**:
  - Migration aditiva `20261209103000_v5_1_0_group_quotes_logistics_link.sql` (+ rollback) ampliando `group_quotes` com perfil (`BANDA`/`CORPORATIVO`/`GRUPO`/`EXCURSAO`), cidade/endereço da casa de show, prazo de chegada, malas/instrumentos, transporte terrestre e `logistics_plan_id`.
  - Novo formulário público [CorporateGroupsRequestForm.tsx](file:///c:/Projetos/SingViagens/src/components/CorporateGroupsRequestForm.tsx) em `/servicos/viagens-corporativas-e-grupos` que cria automaticamente um Plano Logístico em rascunho ([groupRequestBridge.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/groupRequestBridge.ts)) exibido na **Caixa de Entrada** de `/admin/logistica` e com botão **"Abrir Logística"** em `/admin`.
- **Inteligência Preditiva por Casa de Show (`v5.2.0`)**:
  - Migration aditiva `20261209161500_v5_2_0_venue_logistics_history.sql` (+ rollback) criando `venue_logistics_history` com RLS.
  - Motor preditivo puro [venueIntelligence.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/venueIntelligence.ts) + endpoint `/api/logistics/venue-insights` que aprende com cada cenário selecionado/aprovado por casa de show (ponderando mesma casa > local <3 km > mesma cidade, recência, similaridade de passageiros e peso `1.5×` para aprovações; ignorando cancelamentos).
  - Card preditivo no assistente `/admin/logistica` com aplicação 1-clique como **Estimativa** (`APPLY_VENUE_SUGGESTION`, nunca confirmada) e botão **"Aprovar & Fixar na Memória da Casa"** (`APPROVE_PLAN`).

---

## [5.0.0] — 2026-12-09
### Adicionado (Módulo de Inteligência Logística Multimodal para Bandas, Artistas & Eventos)
- **Migration Aditiva no Supabase (`20261209091000_v5_0_0_logistics_intelligence.sql`) + Rollback Seguro (`rollback_v5_0_0_logistics_intelligence.sql`)**:
  - 6 novas tabelas com RLS habilitado (`ground_providers`, `ground_vehicle_types` com 7 veículos padrão Brasil semeados, `logistics_plans`, `ground_quotes`, `logistics_scenarios`, `logistics_audit_logs`), sem qualquer alteração nas 19 tabelas existentes.
- **Serviço Geográfico & Aeroportos Alternativos (`src/lib/logistics/geoService.ts`, `brazilAirportCoords.ts`)**:
  - Geocodificação de origem e evento (Nominatim OpenStreetMap c/ timeout 4s + catálogo offline de 75+ aeroportos e 37 cidades-evento brasileiras), identificação de aeroportos alternativos por raio configurável (padrão `200 km`, `50–400 km`) e cálculo de distância/tempo rodoviário via OSRM com fallback resiliente `HAVERSINE_ESTIMATED`.
- **Motor Independente de Capacidade, Custos e Cenários A–G (`capacityEngine.ts`, `costEngine.ts`, `scenarioOptimizer.ts`)**:
  - Validação separada de assentos vs. bagagens e instrumentos (`m³`/`kg`), alocação automática de múltiplos veículos ou van de carga de apoio (**Cenário G**).
  - Prevenção estrita de dupla contagem (`includesFuel`, `includesTolls`, `includesParking`, `includesRoundTrip`), detecção de cotações vencidas (`validUntil`), bloqueio de preço ausente/expirado como R\$ 0, validação de prazo máximo de chegada (`eventArrivalDeadline` + `connectionBufferMinutes`), alertas obrigatórios de instrumentos em companhias aéreas e recomendação restrita a cenários viáveis **Confirmados**.
- **APIs REST & Interface Admin (`/admin/logistica`)**:
  - 4 novas rotas REST protegidas por RBAC (`/api/logistics/geo`, `/api/logistics/providers`, `/api/logistics/quotes`, `/api/logistics/plans`), reutilizando integralmente `searchFlightsUnifiedGateway` e `assisted_quotes`.
  - Nova página `/admin/logistica` com Mapa Interativo OpenStreetMap + diagrama multimodal (`LogisticsRouteMap.tsx`), comparador agrupado de cenários A–G, proposta WhatsApp pronta, gestão de fornecedores/frota, cotações terrestres manuais versionadas e atalhos em `/admin` e `/admin/cotacoes`.
- **Testes Automatizados (11 Casos Obrigatórios — Seção 12)**:
  - Nova suíte [tests/logistics.test.ts](file:///c:/Projetos/SingViagens/tests/logistics.test.ts) cobrindo todos os 11 cenários obrigatórios (5, 15, 30 e 50 passageiros, destino sem aeroporto, instrumentos volumosos, cotação ausente, cotação vencida, voo incompatível, ida e volta sem dupla contagem e falha de API externa).
  - Documentação técnica completa em [docs/07-MODULO-LOGISTICA-VIAGENS.md](file:///c:/Projetos/SingViagens/docs/07-MODULO-LOGISTICA-VIAGENS.md).

---

## [4.10.2] — 2026-12-08
### Ajustado (Bagagem Avulsa Sob Consulta — Sem Soma Estimada + Aviso Legal em Destaque)
- Atualizados [FlightSearchExperience.tsx](file:///c:/Projetos/SingViagens/src/components/FlightSearchExperience.tsx) e [checkout/page.tsx](file:///c:/Projetos/SingViagens/src/app/checkout/page.tsx):
  - Mantidos os seletores de **Mala Despachada (23kg)** e **Bagagem Especial**, porém removida a soma de valores estimados no total da passagem (`baggageExtraTotal = 0`).
  - Adicionado aviso em destaque âmbar informando que o valor/aquisição de mala avulsa **não está incluso** no preço, que a Sing avaliará disponibilidade junto à companhia aérea para imputar no valor final (**sem possibilidade de desistência após a emissão**), e que o viajante pode optar por adquirir posteriormente direto com a companhia aérea sem solicitar pela Sing.

---

## [4.10.1] — 2026-12-08
### Melhorado (Salto Direto para o Resumo Final ao Selecionar Só Ida ou Volta em Desktop & Mobile)
- Ajustado [FlightSearchExperience.tsx](file:///c:/Projetos/SingViagens/src/components/FlightSearchExperience.tsx) para recolher automaticamente a lista de voos **tanto no celular quanto no desktop** assim que o cliente seleciona o voo de **Somente Ida** ou o voo de **Volta** (em Ida e Volta), centralizando e destacando imediatamente o **Resumo Final + Bagagens + Botão "Ir para Dados dos Passageiros"**, além de adicionar o stepper visual também para buscas **Somente Ida** e manter o botão *"Ver / trocar outros voos"* logo abaixo.

---

## [4.10.0] — 2026-12-08
### Otimizado (Busca Progressiva em Streaming NDJSON + Desacoplamento do Calendário Mensal)
- **Leitura Ultrarrápida de Precificação (`src/lib/db.ts`)**:
  - Criada `fetchPricingConfigFromSupabase()` (busca somente a linha `pricing_rules` com cache de 30s em memória), eliminando o download completo de pedidos, usuários e históricos do Supabase a cada pesquisa de voo.
- **Exibição Progressiva dos Voos da Data Solicitada (`src/lib/flightGateway.ts`, `src/app/api/flights/search/route.ts`, `src/components/FlightSearchExperience.tsx`)**:
  - Novo modo `stream: true` (`application/x-ndjson`) no endpoint `/api/flights/search` (mantendo JSON clássico 100% compatível para integrações externas):
    1. **`PARTIAL_OFFERS`**: exibe imediatamente os voos da data solicitada assim que o **1º motor** responde (APIVIAGENS ou EconoMilha), sem aguardar o provedor mais lento.
    2. **`MERGED_OFFERS`**: atualiza e cruza as tarifas assim que ambos os motores concluem — **antes** da indexação mensal.
    3. **`CALENDAR`**: a faixa de 7 dias e o Top 3 datas mais baratas do mês (`ensureMonthlyCalendarIndexedForRoute`) chegam por último em segundo plano, sem travar a exibição dos voos.
  - Cancelamento automático de streams antigos via `AbortController` quando o usuário troca a data ou faz nova busca.

---

## [4.9.2] — 2026-12-08
### Corrigido (UX Mobile de Seleção de Voos Ida → Volta → Finalizar em `FlightSearchExperience.tsx`)
- **Stepper visual (`1. Ida → 2. Volta → 3. Finalizar`) + Card Minimizado da Ida no Topo**: ao selecionar a Ida no celular, a lista muda exclusivamente para os voos de Volta com rolagem automática suave para o topo e exibe um card compacto com a Ida já escolhida e botão **Trocar Ida**.
- **Recolhimento Automático da Lista & Resumo no Topo no Mobile**: ao selecionar a Volta (ou voo Só Ida), a lista de cards se recolhe automaticamente no celular (com botão opcional para reabrir e trocar), trazendo o **Resumo da Compra + Bagagens + Botão "Ir para Dados dos Passageiros"** direto para o topo da tela com auto-scroll.
- **Barra Inferior Fixa Mobile (`sticky bottom bar`)**: mantém o status da seleção (`Ida ✓` / `Ida ✓ + Volta ✓`), valor total atualizado e botão **Finalizar** sempre visíveis na ponta do polegar em telas móveis, com botão **Selecionar Ida / Volta** em largura total (`w-full`) no mobile.

---

## [4.9.1] — 2026-12-08
### Corrigido (Deep-Link Direto para Aba `Leads & Intenções` no CRM)
- Atualizado o botão **"Ver Timeline & Leads no CRM"** ([LeadIntelligenceCharts.tsx](file:///c:/Projetos/SingViagens/src/components/LeadIntelligenceCharts.tsx)) para apontar para `/admin/crm?tab=leads`, fazendo o CRM ([admin/crm/page.tsx](file:///c:/Projetos/SingViagens/src/app/admin/crm/page.tsx)) abrir automaticamente na aba **Leads & Intenções** (em vez da aba padrão Kanban de demandas).

---

## [4.9.0] — 2026-12-08
### Adicionado (Pós-Venda 100% Automático na Meta Cloud API + Pós-Emissão: Remarcação, Alteração de Malha & Reembolso Parcial)
- **Migration Supabase (`supabase/migrations/20261208124500_v4_9_0_postsale_and_adjustments.sql`)**:
  - Adicionadas em `public.orders` as colunas `post_sale_events` (JSONB), `client_extra_fee_brl`, `client_refund_brl`, `supplier_adjustment_brl` e os carimbos anti-duplicidade `payment_confirmed_wa_sent_at`, `ticket_issued_wa_sent_at` e `post_trip_nps_sent_at`.
- **Pós-Venda Automático via Meta WhatsApp Cloud API Oficial (`src/lib/postSaleWhatsApp.ts`, `src/app/api/payments/asaas/webhook/route.ts`, `src/app/api/admin/checkin-reminders/route.ts`, `src/app/api/cron/post-sale/route.ts`, `vercel.json`)**:
  - **PIX / Cartão Pago**: disparo automático imediato no webhook do Asaas e na transição do CRM para `PAGAMENTO_REALIZADO`.
  - **Bilhete / PNR Emitido**: disparo automático ao mover demanda para `PEDIDO_FINALIZADO` com localizador preenchido + link VIP `/acompanhar/[token]`.
  - **Check-in 48h/24h & Pós-Viagem (+2 dias NPS + Cupom de Indicação)**: novo Cron diário `/api/cron/post-sale` agendado em `vercel.json` (`0 13 * * *` — 10h BRT), usando Meta Cloud API (prioridade 1) + fallback webhook + botão 1-clique `wa.me` no drawer do CRM.
- **Fluxo Pós-Emissão & Recálculo Real no Financeiro (`src/lib/postSaleAdjustments.ts`, `src/lib/travelDemandCrm.ts`, `src/app/api/admin/demands/route.ts`, `src/components/CrmPostSaleDrawerSection.tsx`, `src/app/admin/crm/page.tsx`)**:
  - Nova seção no drawer do `/admin/crm` para registrar **Remarcação**, **Alteração de Malha pela Cia**, **Reembolso Parcial**, **Cancelamento com Multa** e **No-Show**, atualizando PNR/datas/voo e recalculando automaticamente **Receita Líquida, Custo Líquido de Milhas e Lucro Líquido Real** no CRM e no Financeiro (`/admin → Financeiro`).
  - Cobertura ampliada para **34 testes unitários** em `tests/core.test.ts`.

---

## [4.8.0] — 2026-12-08
### Adicionado (Aceleradores Operacionais: Ponte 1-Clique Lead/Alerta → Cotação → Link de Checkout Direto + Extrator Automático de Bilhete/Localizador)
- **Ponte 1-Clique Lead / Alerta → Balcão de Cotações (`src/lib/assistedQuotes.ts`, `src/components/CrmLeadIntelligenceTab.tsx`, `src/app/admin/page.tsx`, `src/app/admin/cotacoes/page.tsx`)**:
  - Botões **"Cotar no Balcão"** (em `/admin/crm` → `Leads & Intenções`) e **"Cotar este Alerta"** (em `/admin` → `Alertas & Leads`) que abrem `/admin/cotacoes` já pré-preenchido com origem, destino, datas, cabine, passageiros, cliente e observações.
- **Link de Checkout Direto para Cotações Assistidas (`src/app/api/checkout-quote/[id]/route.ts`, `src/app/checkout/page.tsx`, `src/app/api/admin/assisted-quotes/route.ts`, `src/app/admin/cotacoes/page.tsx`)**:
  - Novo endpoint público seguro `/api/checkout-quote/[id]` (sem expor custo de milhas, margem ou notas internas) que hidrata `/checkout?quote=COT-...` diretamente no celular/computador do cliente (persistindo mesmo após login Google/e-mail).
  - Botão **"Link Checkout Direto"** em cada cotação do `/admin/cotacoes` e inclusão automática do link nas mensagens de proposta enviadas pelo WhatsApp.
- **Extrator Automático de Localizador & Bilhete da Cia Aérea (`src/lib/ticketConfirmationParser.ts`, `src/app/admin/crm/page.tsx`)**:
  - Novo painel **"Colar Confirmação da Cia (Auto-Preencher)"** no drawer do `/admin/crm`: ao colar o texto do e-mail/PDF/WhatsApp de LATAM, GOL/Smiles, Azul, TAP, AA, Iberia ou Air France (ou clicar em **"Colar e Extrair"**), preenche automaticamente PNR, horários de ida e volta, conexões/voo direto e franquia de bagagem em 1 clique.
  - Cobertura ampliada para **33 testes unitários** em `tests/core.test.ts`.

---

## [4.7.1] — 2026-12-08
### Adicionado (Gauges Semicirculares, Funil de Conversão, Donut e Série Diária 14d no `/admin` e `/admin/crm`)
- **Componente Visual de Inteligência (`src/components/LeadIntelligenceCharts.tsx`)**:
  - **4 Gauges / Velocímetros Semicirculares SVG**: Score Médio dos Leads (`0–100 pts`), Taxa de Identificação (`%`), Leads VIP & Quentes (`%`) e Opt-in LGPD Analytics/Marketing (`%`).
  - **Funil Visual de Conversão (5 etapas)**: Visitantes → Buscas de Voo → Alertas WhatsApp → Cliques WhatsApp → Oferta/Checkout.
  - **Donut SVG de Temperatura** (`VIP`, `QUENTE`, `MORNO`, `FRIO`), comparativo de origem de alertas (**1-Clique em `/pesquisa` vs. Homepage**) e perfil de dispositivos/SO (`iOS`/`Android`/`Desktop`).
  - **Gráfico de Evolução Diária (últimos 14 dias)** com barras empilhadas por intenção + **Gráficos de Barras Horizontais** para Top Cidades (GeoIP Vercel), Top Origens UTM e Rotas Mais Buscadas.
- **Integração nos Painéis (`src/app/admin/page.tsx`, `src/components/CrmLeadIntelligenceTab.tsx`, `src/app/api/admin/leads/route.ts`)**:
  - Exibido diretamente em `/admin` → **Dashboard** e **Alertas & Leads**, e na aba **Leads & Intenções** do `/admin/crm` (com suporte RBAC para `gerenciamento`, `crm` e `operacao`).

---

## [4.7.0] — 2026-12-08
### Adicionado (Inteligência de Leads First-Party, Vercel GeoIP, Alerta 1-Clique, Meta Pixel + GA4, LGPD e CRM Leads & Intenções)
- **Schema First-Party com RLS Estrito (`supabase/migrations/20261208104000_v4_7_0_lead_intelligence.sql`)**:
  - Criadas as tabelas `public.visitor_profiles` (com Lead Scoring determinístico `0..100` e tiers `FRIO`/`MORNO`/`QUENTE`/`VIP`, GeoIP, UTMs first/last-touch, dispositivo e Identity Stitching) e `public.lead_events` (timeline cronológica de intenções), além de enriquecidas as colunas de atribuição e opt-in LGPD em `public.price_alerts`.
- **GeoIP Nativo Vercel & Rastreamento First-Party (`src/lib/leadIntelligence.ts`, `src/lib/clientTracking.ts`, `src/app/api/geo/route.ts`, `src/app/api/leads/track/route.ts`)**:
  - Sugestão automática de aeroporto de origem por cidade/UF via headers nativos `x-vercel-ip-*` (sem pop-up de GPS).
  - Captura automática de UTMs (`utm_source`, `utm_medium`, `utm_campaign`, `gclid`, `fbclid`, `referrer`) e vínculo automático entre buscas anônimas e cliente identificado (*Identity Stitching* no cadastro de alerta ou login).
- **Alerta 1-Clique na Tela de Busca (`src/components/QuickSearchPriceAlertBanner.tsx`, `src/components/FlightSearchExperience.tsx`, `src/components/PortalShowsAndAlertSection.tsx`, `src/components/WhatsAppFloatingButton.tsx`)**:
  - Banner contextual pré-preenchido com a rota, datas e menor tarifa encontrada na tela `/pesquisa` (e no prompt de login), convertendo visitantes com apenas 1 campo (WhatsApp + opt-in LGPD).
- **Banner de Cookies LGPD + Carregamento Condicional Meta Pixel & GA4 (`src/components/LeadTelemetryAndPixels.tsx`, `src/components/CookiePrefsButton.tsx`, `src/app/privacidade/page.tsx`)**:
  - Banner de consentimento granular (Essenciais / Analytics / Marketing) integrado ao layout raiz; `NEXT_PUBLIC_GA4_MEASUREMENT_ID` e `NEXT_PUBLIC_META_PIXEL_ID` só são injetados após consentimento explícito; Política de Privacidade atualizada com botão para reabrir preferências.
- **Nova Aba `Leads & Intenções` no CRM (`src/app/api/admin/leads/route.ts`, `src/components/CrmLeadIntelligenceTab.tsx`, `src/app/admin/crm/page.tsx`)**:
  - Painel no `/admin/crm` com KPIs (Visitantes, Identificados, VIP/Quentes, Classe Executiva, Grupos 3+ pax, Alertas), rankings de Top Cidades (GeoIP), Top Origens UTM e Rotas Mais Buscadas, timeline expansível de eventos por visitante e botão direto de abordagem no WhatsApp com mensagem contextualizada pela rota pesquisada.
  - Cobertura ampliada para **32 testes unitários** em `tests/core.test.ts`.

---

## [4.6.0] — 2026-12-08
### Adicionado (Integração Nativa WhatsApp Business Cloud API Oficial da Meta + Monitoramento Diário Híbrido)
- **Cliente Oficial Meta Cloud API (`src/lib/whatsappCloudApi.ts`, `src/app/api/webhooks/whatsapp-meta/route.ts`)**:
  - Envio direto pela Graph API oficial da Meta (`v21.0`) utilizando modelos aprovados (*Utility templates*, padrão `alerta_tarifa_sing`), normalização automática E.164 BR e endpoint oficial de verificação de webhook (`GET/POST /api/webhooks/whatsapp-meta`).
- **Disparo 100% Automático de Alertas de Tarifas (`src/lib/alertNotifier.ts`, `src/app/api/alerts/monitor/route.ts`, `vercel.json`)**:
  - Prioridade 1 para **Meta WhatsApp Cloud API Oficial** (com fallback para `WHATSAPP_WEBHOOK_URL`).
  - Cron diário atualizado para `HYBRID_SWEEP` (`/api/alerts/monitor?run=hybrid_sweep`): cruza alertas ativos com o cache do portal **e** consulta automaticamente o Histórico de Tarifas do Radar EconoMilha (custo zero de créditos de busca ao vivo), disparando o alerta no WhatsApp automaticamente em caso de queda de preço.
  - Ação `SEND_TEST_WHATSAPP` (restrita a `ADMIN`) em `POST /api/alerts/monitor` para testar o disparo oficial na Meta.
  - Documentação de variáveis em `docs/05-GUIA-DE-DEPLOY-PRODUCAO.md` e cobertura ampliada para **31 testes unitários** em `tests/core.test.ts`.

---

## [4.5.5] — 2026-12-08
### Ajustado (Copy de Atendimento WhatsApp — Remoção de "Suporte Humano")
- Atualizados todos os rótulos e textos de atendimento no botão flutuante (`WhatsAppFloatingButton.tsx`), Homepage (`page.tsx`), Sobre (`sobre/page.tsx`), cartão PNG de bilhete (`TicketShareImageModal.tsx`) e serviços (`siteContent.ts`) de *"Suporte Humano"* para **"Atendimento Sing / Atendimento via WhatsApp"**, refletindo corretamente o fluxo híbrido (automação + equipe).

---

## [4.5.4] — 2026-12-08
### Melhorado (Alerta de Tarifas WhatsApp com Origem, Destino, Data de Ida e Data de Volta)
- **Formulário Completo e Enxuto (`src/components/PortalShowsAndAlertSection.tsx`)**:
  - Agora o monitoramento de tarifas coleta **Show/Artista**, **Cidade de Origem** e **Cidade de Destino** (ambas com `AirportCombobox` global de 5.515 aeroportos e bloqueio automático de mesma cidade), **Data de Ida**, **Data de Volta** (opcional, validada `>=` data de ida) e **WhatsApp**.
- **Persistência de Data de Volta (`supabase/migrations/20261208094000_v4_5_4_price_alerts_return_date.sql`, `src/app/api/portal/route.ts`, `src/lib/db.ts`)**:
  - Adicionada coluna `target_return_date` em `public.price_alerts` (aplicada no Supabase) com validação server-side.

---

## [4.5.3] — 2026-12-08
### Corrigido (Dropdown de Aeroportos sem Corte + Data do Voo Sob Responsabilidade do Viajante)
- **Zero corte no `AirportCombobox` (`src/components/PortalShowsAndAlertSection.tsx`, `src/app/page.tsx`)**:
  - Removido `overflow-hidden` do container do card de Alerta de Preços e da Hero (movendo os glows decorativos para um wrapper interno próprio), garantindo que a lista de sugestões de aeroportos abra livremente por cima da seção sem cortes.
- **Data da Viagem Informada pelo Próprio Usuário (`src/components/PortalShowsAndAlertSection.tsx`)**:
  - Adicionado o campo obrigatório **Data do Voo (Ida)** no Alerta de Tarifas WhatsApp (com aviso de responsabilidade do viajante em caso de alteração na agenda do show) e ajustado o botão **Simular Voo para este Show** para preencher apenas o destino, deixando as datas sob escolha e confirmação do usuário.

---

## [4.5.2] — 2026-12-08
### Corrigido (Navegação de Shows & Festivais, Eliminação de Warnings de Preload e WhatsApp Flutuante)
- **Link `Shows & Festivais` sempre funcional (`src/components/Navbar.tsx`, `src/app/page.tsx`, `src/app/servicos/[slug]/page.tsx`, `src/components/PortalShowsAndAlertSection.tsx`)**:
  - O item **Shows & Festivais** na Navbar e no Bento Grid agora abre a página dedicada `/servicos/viagens-para-shows-e-eventos` (integrada com a vitrine dinâmica de shows do Supabase + alerta WhatsApp de 3 campos), em vez de depender da âncora `/#shows-agenda` quando não há shows cadastrados.
- **Zero Warnings de Preload de `logo.png` no Console (`src/app/layout.tsx`, `src/components/Footer.tsx`)**:
  - Removido o ícone redundante `/logo.png` dos metadados (mantendo `/icon.svg` limpo) e adicionado `prefetch={false}` no link `/sobre` para evitar o aviso do Chrome de preload não utilizado na Home.
- **Botão Flutuante WhatsApp Atualizado (`src/components/WhatsAppFloatingButton.tsx`)**:
  - Número atualizado para o contato oficial `(11) 99800-7464`, rótulo **Suporte Humano** e visual alinhado ao Design System `#0B0F19` + `#10B981`.

---

## [4.5.1] — 2026-12-08
### Corrigido (Banners de Shows 100% Dinâmicos pelo Cadastro do Admin + Imagem Personalizável)
- **Vitrine de Shows 100% Real (`src/components/PortalShowsAndAlertSection.tsx`)**:
  - Removidos os 4 banners fixos de fallback (`DEFAULT_FEATURED_SHOWS`): agora a seção **"Agenda de Shows & Destinos Conectados"** exibe **exclusivamente** os shows ativos cadastrados no Supabase (`public.featured_shows` via `/admin` → **Shows & Cupons**), ocultando a seção automaticamente quando não houver shows cadastrados e adaptando o grid para 1, 2, 3 ou 4+ eventos.
- **Capa Personalizável por Show (`supabase/migrations/20261208090500_v4_5_1_featured_shows_image_url.sql`, `src/app/api/portal/route.ts`, `src/app/admin/page.tsx`, `src/lib/db.ts`)**:
  - Nova coluna `image_url` em `public.featured_shows` permitindo escolher um dos 4 temas atmosféricos de palco ou colar uma URL de imagem própria diretamente no painel Admin.

---

## [4.5.0] — 2026-12-08
### Melhorado (Redesign Modern Travel-Tech & Live Entertainment da Homepage e Design System)
- **Novo Design System (`src/app/globals.css`, `src/app/layout.tsx`)**:
  - Paleta modernizada combinando clareza de OTA com energia de eventos ao vivo: canvas `#F8FAFC`, cards `#FFFFFF`, contraste Deep Midnight Navy `#0B0F19`, cor primária Azul Royal `#2563EB` / Índigo `#4F46E5`, badges de economia em Verde Esmeralda `#10B981` e gradiente Roxo → Magenta exclusivo em tags de shows/festivais.
  - Tipografia **Plus Jakarta Sans** para títulos e **Inter** com `tabular-nums` para valores monetários.
- **Navbar Minimalista Sticky & Rodapé Completo (`src/components/Navbar.tsx`, `src/components/Footer.tsx`)**:
  - Navegação enxuta para visitantes/clientes (`Buscar Voos`, `Shows & Festivais`, `Classe Executiva`, `Dúvidas`), botão rápido de suporte **WhatsApp** e CTA destaque **Minha Conta / Entrar** (preservando o botão `Sair` ao lado do nome e o escopo estrito de Workspace Admin RBAC).
  - Footer estruturado em `#0B0F19` com selos **Cadastur** e **SSL 256-bit**, contatos `(11) 99800-7464` / `contato@singviagens.com.br` e links da área do cliente.
- **Hero de Alta Conversão + Buscador na Primeira Dobra (`src/app/page.tsx`, `src/components/FlightSearchExperience.tsx`, `src/components/AirportCombobox.tsx`)**:
  - Headline de impacto, card flutuante Glassmorphism de **Comparativo Real** (`Sing Turismo R$ 1.250 — Economia de R$ 250` vs `Direto na Cia Aérea R$ 1.500 — Mesmo voo LA3418`), buscador completo integrado já acima da dobra com ícones, CTA **Buscar e Comparar Passagens** (sem menções técnicas como "API Real") e barra social proof das companhias comparadas.
- **Agenda de Shows Dark `#0B0F19` + Alerta WhatsApp Simplificado (`src/components/PortalShowsAndAlertSection.tsx`, `public/shows/*.jpg`)**:
  - 4 cards verticais com fotografias editoriais atmosféricas de shows (`GIG`, `GRU`, `LIS`, `MIA`), overlay escuro, tags roxo-magenta e botão direto **Simular Voo para este Show**.
  - Banner horizontal de monitoramento de tarifas simplificado com apenas **3 campos inline** (`Qual Show ou Artista?`, `Cidade de Saída` com `AirportCombobox` e `Seu WhatsApp`) + **Ativar Alerta Gratuito**.
- **Bento Grid Assimétrico, Modalidades Compactas e FAQ Accordion (`src/app/page.tsx`, `src/components/FaqAccordion.tsx`)**:
  - Bento Grid de 4 diferenciais (*Comparativo Lado a Lado*, *Logística de Evento*, *Código Localizador Oficial*, *Suporte Humano via WhatsApp*), 4 cards horizontais de modalidades de emissão e Accordion limpo com as 5 dúvidas principais.

---

## [4.4.3] — 2026-12-07
### Corrigido (Detecção Dinâmica de Provedores OAuth Ativos no Supabase)
- **Endpoint `/api/account?mode=oauth_providers` + Ocultação Inteligente (`src/app/api/account/route.ts`, `src/app/conta/page.tsx`)**:
  - O servidor consulta `/auth/v1/settings` no Supabase Auth para verificar se `google` e `apple` estão realmente habilitados antes de exibir os botões de login social em `/conta`.
  - Evita que usuários vejam a página de erro JSON `{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}` enquanto os provedores OAuth não estiverem ativados no painel do Supabase — e faz os botões aparecerem automaticamente assim que forem ativados.

---

## [4.4.2] — 2026-12-07
### Melhorado (UX de Logout ao Lado do Nome do Usuário & Limpeza do Cabeçalho em `/conta`)
- **Botão `Sair` Integrado ao Lado do Nome do Usuário (`src/components/Navbar.tsx`, `src/app/conta/page.tsx`)**:
  - Na barra superior (`Navbar`), o botão **`Sair`** agora fica agrupado diretamente ao lado do nome do usuário (desktop e mobile), permitindo encerrar a sessão de qualquer tela sem precisar abrir `/conta`.
  - No card de perfil em `/conta`, o botão **`Sair`** também foi posicionado ao lado do nome do usuário.
  - Removidos do painel do título em `/conta` os botões duplicados (`Cotação via Atendente`, `CRM de Demandas`, `Painel Admin` e `Sair`), mantendo o cabeçalho limpo e os atalhos concentrados na lateral esquerda.

---

## [4.4.1] — 2026-12-07
### Corrigido (Segurança Crítica P0 na Autenticação — Remoção de Login Social Simulado e Hardening de Sessão)
- **Remoção do Botão Hardcoded de Admin e Modal Social Simulado (`src/app/conta/page.tsx`)**:
  - Removido o modal legado de login social que sugeria diretamente o e-mail do administrador (`ADMIN`) em 1 clique e expunha dados de exemplo no cliente.
  - Botões **Google (OAuth)** e **ID Apple (OAuth)** agora redirecionam diretamente para o fluxo oficial **OAuth 2.0 do Supabase Auth** com `prompt=select_account` no Google — abrindo o seletor real da(s) conta(s) conectadas no navegador do usuário, com tratamento amigável de erros de retorno.
  - Removidos fallbacks residuais de e-mail administrativo em `src/app/conta/page.tsx`.
- **Bloqueio de Bypasses no Backend (`src/app/api/account/route.ts`, `src/lib/authSession.ts`)**:
  - Ação `SOCIAL_AUTH` sem token OAuth verificado **desativada com HTTP `403`** (apenas `SUPABASE_TOKEN_SYNC` validando JWT real em `/auth/v1/user` com e-mail verificado é aceita para login social).
  - Corrigida brecha em `VERIFY_EMAIL` via `validateEmailVerificationCode`: agora exige `emailVerified === false`, código armazenado não vazio de 6 dígitos, comparação em tempo constante (`timingSafeEqual`) e invalidação imediata do código após o uso.
  - Cobertura ampliada para **30 testes unitários** em `tests/core.test.ts`.

---

## [4.4.0] — 2026-12-07
### Adicionado (Autocomplete Padrão Grandes Cias Aéreas — 5.515 Aeroportos Mundiais, "Todos os Aeroportos" e Destinos Turísticos)
- **Base Mundial Offline de Aeroportos Comerciais (`src/data/worldAirportsCompact.json`, `src/lib/worldAirportsSearch.ts`, `src/app/api/airports/search/route.ts`)**:
  - Catálogo completo com **5.515 aeroportos comerciais IATA do mundo inteiro** (sendo **345 aeroportos somente no Brasil**), servido via endpoint interno `GET /api/airports/search` em memória (< 5ms, custo zero de API e sem pesar o bundle do navegador).
- **Agrupamento Metropolitano "Todos os Aeroportos" & Destinos Turísticos (`src/data/airports.ts`)**:
  - Inclusão de **19 grupos metropolitanos** (`SAO`, `RIO`, `BHZ`, `BUE`, `NYC`, `LON`, `PAR`, `ROM`, `MIL`, `TYO`, `WAS`, `CHI`, `IST`, `YTO`, `SEL`, `OSA`, `HOU`, `DFW`, `MEX`) exibidos em **árvore** (ex.: **`SAO` — São Paulo — Todos os aeroportos** com `GRU`, `CGH` e `VCP` indentados abaixo), respeitando integralmente o bloqueio de mesma cidade (`SAO` bloqueia `GRU`/`CGH`/`VCP`; `RIO` bloqueia `GIG`/`SDU`).
  - Busca por **destinos turísticos e apelidos** (`Gramado`, `Canela`, `Beto Carrero`, `Balneário Camboriú`, `Disney`, `Búzios`, `Jericoacoara`, `Porto de Galinhas`, `Maragogi`, `Chapada Diamantina`, `Bonito`, `Jalapão`, `Lençóis Maranhenses`, `Trancoso`, `Noronha`, `Rock in Rio`, `The Town`, etc.) com badge visual do destino correspondente.
- **Componente Reutilizável `AirportCombobox` (`src/components/AirportCombobox.tsx`)**:
  - Digitação direta no próprio campo (estilo Google Flights / LATAM / Decolar) com resultados instantâneos + enriquecimento assíncrono na base mundial, navegação por teclado (`↑`/`↓`/`Enter`/`Esc`), árvore visual e suporte a código IATA livre.
  - Integrado em todas as telas: Busca Principal (`FlightSearchExperience.tsx`), Radar de Preços (`PriceRadarExperience.tsx`), Cotação via Atendente (`/admin/cotacoes`) e Alertas de Shows (`PortalShowsAndAlertSection.tsx`).
  - Cobertura ampliada para **29 testes unitários** em `tests/core.test.ts`.

---

## [4.3.1] — 2026-12-07
### Melhorado (Base Global de Aeroportos + Bloqueio Automático de Origem/Destino na Mesma Cidade)
- **Catálogo Completo de Aeroportos (`src/data/airports.ts`)**:
  - Expansão de 26 para **mais de 190 aeroportos comerciais** cobrindo **todas as 27 capitais brasileiras**, **~65 aeroportos regionais e turísticos do Brasil** (ex.: `NVT`, `JOI`, `XAP`, `JJG`, `LDB`, `MGF`, `IGU`, `CXJ`, `RAO`, `SJP`, `UDI`, `BPS`, `IOS`, `JDO`, `IMP`, `STM`, `FEN`, `BYO` e mais) e **~105 hubs internacionais** (Américas, Caribe, Europa, Oriente Médio, África, Ásia e Oceania).
  - Busca inteligente sem acento (`searchAirports`) priorizando correspondência exata de IATA e cidade, além de suporte a **código IATA personalizado de 3 letras** caso o usuário digite um aeroporto ainda menor não listado.
- **Regra Estrita de Mesma Cidade (`isSameCityAirports` — Frontend + Backend)**:
  - Agrupamento metropolitano (`cityGroup`) garantindo que, ao escolher uma cidade de origem, **nenhum aeroporto da mesma cidade** possa ser escolhido como destino (mesmo sendo aeroportos diferentes, ex.: `GRU`/`CGH`/`VCP`, `GIG`/`SDU`, `CNF`/`PLU`, `EZE`/`AEP`, `JFK`/`EWR`/`LGA`, `LHR`/`LGW`/`STN`, `CDG`/`ORY`, `HND`/`NRT`, `FCO`/`CIA`, `MXP`/`LIN`, `IST`/`SAW`).
  - Aplicado nos seletores da Busca Principal (`FlightSearchExperience.tsx`), Radar de Preços (`PriceRadarExperience.tsx`), Alertas de Shows (`PortalShowsAndAlertSection.tsx`) e Cotação via Atendente (`/admin/cotacoes`), com ocultação automática, limpeza de conflito ao trocar a origem e validação server-side HTTP `400` em `/api/flights/search`, `/api/v1/flights/search`, `/api/flights/history`, `/api/admin/assisted-quotes` e `/api/portal`.
  - Cobertura ampliada para **28 testes unitários** em `tests/core.test.ts`.

---

## [4.3.0] — 2026-12-07
### Adicionado (Integração Nativa Asaas API v3 — PIX Dinâmico Taxa Fixa + Baixa Automática no CRM)
- **Gateway Asaas v3 (`src/lib/asaasGateway.ts`)**:
  - Cadastro/busca inteligente de clientes por CPF/e-mail (`notificationDisabled: true`), emissão de cobrança `PIX` (`POST /v3/payments`) e recuperação de QR Code Base64 + PIX Copia e Cola dinâmico (`GET /v3/payments/{id}/pixQrCode`), com detecção automática de Sandbox vs Produção (`ASAAS_API_KEY` / `ASAAS_ENV`).
- **Webhook Oficial Asaas (`src/app/api/payments/asaas/webhook/route.ts`)**:
  - Validação em tempo constante do header `asaas-access-token` (`ASAAS_WEBHOOK_TOKEN`), baixa automática de eventos `PAYMENT_RECEIVED` / `PAYMENT_CONFIRMED` movendo a demanda no CRM para **`PAGAMENTO_REALIZADO`**, registrando auditoria e alertando a equipe no Telegram/WhatsApp.
- **Prioridade no CRM & Portal VIP (`src/app/api/admin/demands/route.ts`, `src/app/admin/crm/page.tsx`, `src/app/acompanhar/[token]/page.tsx`)**:
  - Quando `ASAAS_API_KEY` estiver configurada na Vercel, o botão do CRM assume automaticamente **"Gerar PIX Dinâmico (Asaas)"** e o `/acompanhar/[token]` exibe QR Code + atualização ao vivo pós-pagamento.
  - Documentação atualizada em `docs/05-GUIA-DE-DEPLOY-PRODUCAO.md` e cobertura ampliada para **27 testes unitários** em `tests/core.test.ts`.

---

## [4.2.0] — 2026-12-07
### Adicionado (Link de Pagamento no Cartão de Crédito 1x–12x com Repasse Automático de Taxa & Baixa Automática)
- **Migration & Motor Gross-up (`supabase/migrations/20261207141500_v4_2_credit_card_installments_and_fee_passthrough.sql`, `src/lib/cardInstallments.ts`, `src/lib/db.ts`)**:
  - Novas colunas `card_checkout_url`, `card_payment_id`, `card_installments`, `card_fee_percent`, `card_total_with_fee_brl`, `card_provider` e `card_paid_at` em `public.orders`.
  - Fórmula de repasse real (*gross-up*: `valorBruto = valorLiquido / (1 - taxa/100)`) para 1x a 12x garantindo **100% da margem líquida da Sing Viagens** com taxa editável pelo operador.
- **Geração de Link Cartão Mercado Pago + Baixa Automática via Webhook (`src/lib/paymentGateway.ts`, `src/app/api/admin/demands/route.ts`, `src/app/api/payments/webhook/route.ts`)**:
  - Nova ação `GENERATE_CARD_LINK` no CRM gerando link real do **Mercado Pago Checkout Pro** (restrito a cartão e limitado ao nº de parcelas acordado, com retorno direto para `/acompanhar/trk_...`) ou salvando link externo manual (Asaas/PagBank/InfinitePay).
  - Webhook `/api/payments/webhook` atualizado para reconhecer aprovações de cartão, gravar `card_paid_at`, mudar automaticamente para **`PAGAMENTO_REALIZADO`**, registrar `PAGAMENTO_CARTAO_AUTOMATICO` na auditoria e alertar a equipe.
- **UI no CRM e no Portal VIP do Cliente (`src/app/admin/crm/page.tsx`, `src/app/acompanhar/[token]/page.tsx`, `src/lib/travelDemandCrm.ts`)**:
  - Bloco interativo de **Cartão Parcelado (1x–12x)** no drawer do CRM com cálculo ao vivo, cópia de link e envio no WhatsApp (além da inclusão automática na mensagem de cobrança PIX quando preenchido).
  - Portal `/acompanhar/[token]` exibe opção **Pagar no Cartão Agora** + simulador transparente **1x a 12x** ao lado do PIX à vista.
  - Cobertura ampliada para **26 testes unitários** em `tests/core.test.ts`.

---

## [4.1.3] — 2026-12-07
### Adicionado (Coluna "Pedido Cancelado" + Arrastar e Soltar Cards no Kanban do CRM)
- **Coluna 6 — Pedido Cancelado (`src/lib/travelDemandCrm.ts`, `src/app/admin/crm/page.tsx`)**:
  - Kanban expandido para exibir todas as 6 colunas (`Solicitação Pendente`, `Solicitação em Andamento`, `Pendente Pagamento`, `Pagamento Realizado`, `Pedido Finalizado` e **`Pedido Cancelado`**), além dos atalhos **Cancelar Pedido** / **Reativar → Solicitação Pendente** no drawer.
- **Drag-and-Drop entre Status no Kanban (`src/app/admin/crm/page.tsx`)**:
  - Cards arrastáveis entre qualquer coluna com feedback visual de zona de destino, confirmação de segurança ao soltar em **Pedido Cancelado**, atualização otimista instantânea com rollback em caso de erro, persistência no Supabase e registro automático no `crm_audit_log`.

---

## [4.1.2] — 2026-12-07
### Melhorado (Submenu Lateral Esquerdo no Painel Admin `/admin`)
- **Navegação Lateral Fixa no `/admin` (`src/app/admin/page.tsx`, `src/components/AdminV3ModulesPanel.tsx`)**:
  - Reorganização do Painel Admin em **submódulos dedicados no menu lateral esquerdo** (sticky no desktop + barra horizontal compacta no mobile), respeitando o RBAC e sincronizando com `?tab=...`:
    - **Gerenciamento**: `Dashboard & Pedidos`, `Financeiro & Fornecedores`, `Precificação & LCM`, `Shows & Cupons`, `Equipe & Perfis RBAC` e `APIs & Auditoria`.
    - **Operação & Motores**: `Motores de Voos` (APIVIAGENS + EconoMilha + Inteligência de Rotas) e `Alertas & Grupos` (Leads de Shows + Alertas MCP + Excursões).
    - **Atendimento & Balcão**: atalhos diretos para `CRM de Demandas` e `Cotação via Atendente`.

---

## [4.1.1] — 2026-12-07
### Melhorado (Separação de Escopo Admin vs. Cliente na Navbar & Correção de Corte no "Buscar Passagens")
- **Navbar com Escopo Estrito por Perfil (`src/components/Navbar.tsx`)**:
  - Container ampliado de `max-w-6xl` para `max-w-7xl` e removido `overflow-hidden` que cortava a borda direita do botão **"Buscar Passagens"**.
  - **Usuários Administradores (`isAdminStaff`)** agora visualizam exclusivamente o **Workspace Admin** (`Painel Admin`, `CRM Demandas`, `Cotações Atendente` e `Radar Preços` conforme módulos RBAC), sem links de vitrine pública e **sem** o botão cliente **"Buscar Passagens"**.
  - **Visitantes e Clientes** continuam visualizando a vitrine completa e o botão **"Buscar Passagens"** com espaçamento responsivo sem cortes.
- **Alinhamento em `/admin` e `/conta` (`src/app/admin/page.tsx`, `src/app/conta/page.tsx`)**:
  - Removidos atalhos de busca pública para contas administrativas em `/admin` e `/conta`, adicionando acesso direto à **Cotação via Atendente** no card administrativo de `/conta`.

---

## [4.1.0] — 2026-12-07
### Adicionado (Onda 3 — Lembretes Automáticos de Check-in 48h/24h, Bilhete PNG Enriquecido & Cartão PNG de Cotação)
- **Migration & Domínio de Check-in (`supabase/migrations/20261207114500_v4_1_checkin_reminders_and_ticket_enrichment.sql`, `src/lib/checkinReminders.ts`, `src/lib/db.ts`)**:
  - Novas colunas `baggage_summary`, `outbound_stops_label`, `return_stops_label`, `checkin_reminder_sent_at` e `return_checkin_reminder_sent_at` em `public.orders`.
  - Motor `findUpcomingCheckinCandidates` identifica automaticamente voos de **Ida e Volta** em `PAGAMENTO_REALIZADO` / `PEDIDO_FINALIZADO` nas próximas 72h (classificando urgência `≤ 24h` e janela `48h`) e monta mensagem VIP com link oficial de check-in da Cia Aérea (`LATAM`, `GOL`, `AZUL`, `TAP`, `IBERIA`, `AMERICAN`, `AIR FRANCE`), horário, bagagem, conexão e localizador.
- **Fila de Check-in 1-Clique no CRM & Suporte a Cron (`src/app/api/admin/checkin-reminders/route.ts`, `src/app/admin/crm/page.tsx`)**:
  - Barra interativa **Fila de Check-in VIP (Próximas 72h)** no topo do `/admin/crm` com botão 1-clique por passageiro e selo `Enviado ✓` + registro no `crm_audit_log`.
  - Suporte nativo a automação agendada (`GET /api/admin/checkin-reminders?cron=1` autenticado via `Bearer $CRON_SECRET`).
- **Bilhete Visual PNG Enriquecido (`src/components/TicketShareImageModal.tsx`, `src/app/acompanhar/[token]/page.tsx`, `src/app/checkout/page.tsx`)**:
  - O Cartão de Embarque VIP em PNG agora exibe **Escalas/Conexões** em cada trecho (`Voo Direto` ou `1 conexão em ...`) e faixa dedicada de **Franquia de Bagagem Inclusa**, preenchidos automaticamente no `/checkout` e editáveis no `/admin/crm`.
- **Gerador de Proposta Visual de Cotação em PNG (`src/components/QuoteProposalImageModal.tsx`, `src/app/admin/cotacoes/page.tsx`)**:
  - Novo botão **"Cartão PNG da Proposta"** em cada cotação registrada no `/admin/cotacoes`, gerando imagem VIP (`1080px`) com Logo Sing Viagens, horários de Ida/Volta, comparativo **Preço Cia Aérea (riscado) × Valor Sing Viagens** e destaque verde **"VOCÊ ECONOMIZA R$ X,XX (Y% OFF)"**, pronto para compartilhar no WhatsApp ou colar (`Ctrl+V`) no WhatsApp Web.
  - Cobertura ampliada para **25 testes unitários** em `tests/core.test.ts`.

---

## [4.0.0] — 2026-12-07
### Adicionado (Onda 2 — PIX Dinâmico com Baixa Automática & Portal VIP de Acompanhamento sem Login)
- **Migration PIX Dinâmico & Tracking Token (`supabase/migrations/20261207111500_v4_0_dynamic_pix_and_client_tracking.sql`, `src/lib/db.ts`)**:
  - Novas colunas `tracking_token` (índice único parcial `trk_...` preenchido inclusive para demandas existentes), `pix_payment_id`, `pix_qr_code_base64`, `pix_expires_at`, `pix_paid_at` e `pix_provider` em `public.orders`.
- **Gerador Oficial PIX BACEN EMV & Integração Mercado Pago com Baixa Automática (`src/lib/pixEmv.ts`, `src/app/api/admin/demands/route.ts`, `src/app/api/payments/webhook/route.ts`, `src/app/api/payments/status/route.ts`, `src/lib/alertNotifier.ts`)**:
  - Nova ação `GENERATE_DYNAMIC_PIX` no CRM: gera PIX Dinâmico real via **Mercado Pago** (com QR Code Base64 + Webhook automático) quando `MERCADOPAGO_ACCESS_TOKEN` está configurado, ou gera **BR Code PIX Copia e Cola oficial BACEN EMVCo com CRC-16/CCITT** preenchido com valor exato quando usando chave PIX própria.
  - Ao receber aprovação no webhook `/api/payments/webhook`, a demanda muda automaticamente para **`PAGAMENTO_REALIZADO`**, grava `pix_paid_at` + entrada no `crm_audit_log` e envia alerta imediato para a equipe via Telegram/WhatsApp (`notifyTeamPaymentConfirmed`).
- **Portal VIP Público sem Login `/acompanhar/[token]` (`src/app/api/tracking/[token]/route.ts`, `src/app/acompanhar/[token]/page.tsx`, `src/app/checkout/page.tsx`, `src/app/admin/crm/page.tsx`, `src/lib/travelDemandCrm.ts`)**:
  - Página exclusiva e segura (token não adivinhável `trk_...`, CPFs mascarados por LGPD, zero exposição de custo de milhas/vendedor/margem) com **Timeline de 5 etapas atualizada ao vivo a cada 10s**, **QR Code + PIX Copia e Cola 1-clique** quando em *Pendente Pagamento*, **Localizador Oficial (PNR) copiável** e **download do Bilhete VIP em PNG com Logo Sing Viagens e Horários**.
  - Link `/acompanhar/trk_...` incluído automaticamente na mensagem de cobrança do WhatsApp, no drawer do CRM (copiar/abrir em 1 clique) e na confirmação do `/checkout`.
  - Cobertura ampliada para **24 testes unitários** em `tests/core.test.ts`.

---

## [3.9.0] — 2026-12-07
### Adicionado (Módulo de Cotação Assistida via Atendente com Admin Originador, Busca Integrada e Conversão p/ CRM)
- **Migration & Domínio (`supabase/migrations/20261207104000_v3_9_assisted_quotes.sql`, `src/lib/assistedQuotes.ts`)**:
  - Nova tabela `public.assisted_quotes` (RLS ativo, acesso bloqueado para `anon`/`authenticated`) registrando o **usuário administrador originador** (`originated_by_admin_email` / `originated_by_admin_name`), canal de atendimento, dados do cliente, pedido enviado ao atendente, voo cotado (Ida/Volta + horários exatos + milhas + custo + preço Sing + economia), status da negociação e vínculo com a demanda convertida (`converted_order_id`).
- **API de Cotações Assistidas (`src/app/api/admin/assisted-quotes/route.ts`)**:
  - Protegida por RBAC (`crm`, `gerenciamento`, `operacao`), retorna lista de administradores originadores, carteira de clientes/passageiros frequentes, estatísticas por administrador e suporta criação, edição, envio de proposta formatada no WhatsApp (`MARK_SENT_WHATSAPP`) e conversão direta em Demanda no CRM (`CONVERT_TO_DEMAND` gerando protocolo `DEM-...` com `crm_audit_log` e alerta instantâneo da equipe).
- **Tela Dedicada `/admin/cotacoes` & Integração de Fluxo (`src/app/admin/cotacoes/page.tsx`, `src/app/admin/crm/page.tsx`, `src/app/admin/page.tsx`, `src/components/Navbar.tsx`)**:
  - Permite selecionar o administrador que originou a cotação, vincular cliente cadastrado (ou informar novo), executar a cotação integrada diretamente nos motores de voo (`POST /api/flights/search` — Ao Vivo ou Cache 0 créditos), selecionar 1-clique os voos de Ida/Volta, enviar proposta no WhatsApp e clicar em **"Seguir Fluxo → Criar Demanda CRM"** abrindo a demanda direto no drawer do `/admin/crm?demandId=DEM-...`.
  - Cobertura ampliada para **23 testes unitários** em `tests/core.test.ts`.

---

## [3.8.0] — 2026-12-07
### Adicionado (Onda 1 — Fornecedores de Milhas, Financeiro Real, Alerta Instantâneo de Demandas, SLA Visual & Auditoria por Operador)
- **Cadastro de Fornecedores / Vendedores de Milhas & Financeiro Real (`supabase/migrations/20261207101000_v3_8_suppliers_sla_audit_and_finance.sql`, `src/lib/milesSuppliers.ts`, `src/app/api/admin/suppliers/route.ts`, `src/components/AdminFinanceAndSuppliersCard.tsx`, `src/app/admin/page.tsx`)**:
  - Nova tabela `public.miles_suppliers` (RLS ativo, bloqueada para `anon`/`authenticated`) com Nome, E-mail, `@telegram`, WhatsApp, Chave PIX, Companhias atendidas e Observações.
  - Seleção **1-clique** de fornecedor no `/admin/crm` (preenchendo Nome, E-mail e Chave PIX + botão direto para `https://t.me/@usuario`) e baixa de pagamento ao vendedor (`miles_seller_paid` / `miles_seller_paid_at`).
  - Novo painel **Financeiro Real** no `/admin` (`computeFinanceSummary`): **Contas a Receber (Clientes)**, **Recebido (Caixa)**, **Contas a Pagar (Vendedores de Milhas)** com botão 1-clique para copiar PIX e marcar como pago, e **Lucro Líquido Real Fechado**.
- **Alerta Instantâneo de Nova Demanda & SLA Visual no Kanban (`src/lib/alertNotifier.ts`, `src/app/api/account/route.ts`, `src/lib/travelDemandCrm.ts`, `src/app/admin/crm/page.tsx`)**:
  - A cada nova solicitação criada em `/checkout`, dispara alerta imediato para a equipe via **Telegram Bot** (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_ALERTS_CHAT_ID` / `TELEGRAM_ALLOWED_USER_IDS`) e/ou **WhatsApp Webhook** (`WHATSAPP_WEBHOOK_URL` + `SING_TEAM_WHATSAPP`).
  - Cronômetro de **SLA Visual ao vivo** no Kanban (atualizado a cada 30s): amarelo (`WARNING`) a partir de **15 min** e vermelho urgente (`CRITICAL`) a partir de **30 min** para demandas em `SOLICITACAO_PENDENTE` e `SOLICITACAO_EM_ANDAMENTO`, com banner de alerta no topo do CRM.
- **Log de Auditoria por Operador RBAC (`src/lib/db.ts`, `src/app/api/admin/demands/route.ts`, `src/app/admin/crm/page.tsx`)**:
  - Persistência de `assigned_operator_email`, `last_updated_by_email` e `crm_audit_log` (JSONB) gravando automaticamente quem assumiu, alterou status, PNR, valores ou marcou pagamento ao vendedor, com nova seção **4. Auditoria & Histórico por Operador** no drawer do CRM.
  - Cobertura ampliada para **22 testes unitários** em `tests/core.test.ts`.

---

## [3.7.0] — 2026-12-07
### Adicionado (Bilhete Visual VIP em PNG com Logo Sing Viagens, Horários de Ida/Volta & Localizador Separado p/ WhatsApp)
- **Persistência de Horários dos Voos (`supabase/migrations/20261207095000_v3_7_flight_times_and_boarding_card.sql`, `src/lib/db.ts`, `src/app/checkout/page.tsx`, `src/app/api/account/route.ts`, `src/app/api/admin/demands/route.ts`)**:
  - Novas colunas `outbound_departure_time`, `outbound_arrival_time`, `return_departure_time`, `return_arrival_time`, `return_airline` e `return_flight_code` preenchidas automaticamente no `/checkout` e editáveis no `/admin/crm`.
- **Gerador de Imagem PNG do Bilhete VIP (`src/components/TicketShareImageModal.tsx`)**:
  - Gera instantaneamente cartão de embarque visual em PNG (`1080px`) com a **Logo oficial da Sing Viagens**, destaque do Localizador Oficial (PNR), nome(s) do(s) passageiro(s), trechos de Ida e Volta e **horários exatos em laranja negrito**.
  - Ações de 1 clique: **Compartilhar Imagem (Celular / WhatsApp)** via Web Share API, **Copiar Imagem (`Ctrl+V` direto no WhatsApp Web)**, **Baixar PNG** e **Enviar/Copiar Somente o Localizador Separado** (`wa.me/<tel>?text=<PNR>`) para facilitar a cópia pelo cliente.
- **Horários nas Mensagens de Texto (`src/lib/travelDemandCrm.ts`, `src/app/admin/crm/page.tsx`)**:
  - Mensagens WhatsApp (cobrança e passageiro) e Telegram (vendedor de milhas) agora incluem os horários completos de Ida e Volta + link rápido `pnrOnlyDeepLink`.

---

## [3.6.0] — 2026-12-07
### Adicionado (RBAC Multi-Perfis para Administradores — Módulos CRM, Gerenciamento e Operação)
- **Migration & Domínio RBAC (`supabase/migrations/20261207091000_v3_6_admin_rbac_profiles.sql`, `src/lib/adminRbac.ts`, `src/lib/db.ts`)**:
  - Novas colunas `admin_profile` (`SUPER_ADMIN`, `GERENTE`, `OPERADOR`, `ATENDENTE_CRM`, `PERSONALIZADO`, `CUSTOMER`) e `admin_modules` (`["crm", "gerenciamento", "operacao"]`) em `public.users`.
- **Segurança Server-Side por Módulo (`src/lib/authSession.ts`, `src/app/api/admin/*`)**:
  - Cookie `HttpOnly` JWT agora transporta `adminProfile` e `adminModules`.
  - Novas guardas `requireAdminModule(request, module)` aplicadas em todas as rotas administrativas: `crm` (`/api/admin/demands`), `gerenciamento` (`/api/admin/pricing`, `/api/admin/miles-import`, `/api/admin/api-keys`, `/api/admin/quote-audit`, `/api/admin/users`) e `operacao` (`/api/admin/economilha-alerts` e leitura operacional).
- **Painel de Gestão de Equipe Administrativa (`src/app/api/admin/users/route.ts`, `src/components/AdminTeamAccessCard.tsx`)**:
  - Permite criar novos usuários administrativos, promover contas existentes, escolher perfil pronto ou personalizar checkboxes dos 3 módulos (`CRM`, `Gerenciamento`, `Operação`), redefinir senha e revogar acesso (com proteção blindada ao Administrador Master).
- **UI Adaptativa por Perfil (`src/components/Navbar.tsx`, `src/app/admin/page.tsx`, `src/components/AdminV3ModulesPanel.tsx`, `src/app/conta/page.tsx`)**:
  - Cada perfil visualiza apenas os menus, botões e módulos autorizados (ex.: `ATENDENTE_CRM` acessa diretamente `/admin/crm`; `OPERADOR` não vê dados financeiros/precificação/chaves API).
  - Cobertura ampliada para **21 testes unitários** em `tests/core.test.ts`.

---

## [3.5.0] — 2026-12-07
### Adicionado (Bot do Telegram + Importador de Boletim LCM ALERTAS com Acréscimo Padrão +R$ 0,50)
- **Parser Oficial do Boletim LCM ALERTAS (`src/lib/lcmMilesParser.ts`)**:
  - Extrai automaticamente as médias diárias de **Latam** (`LATAM`), **Smiles** (`GOL`), **Azul** (`AZUL`), **Tap** (`TAP`) e **Ibéria** (`IBERIA` adicionada em `AirlineKey`, `DEFAULT_DB`, EconoMilha e APIVIAGENS) do post *"Balcão de Milhas, últimas 24 horas"*, ignorando valores secundários (`acima de 300k`), aplicando **+R$ 0,50** de segurança por padrão e travando valores fora da faixa segura (`R$ 8` a `R$ 95`).
- **Webhook do Bot Telegram (`src/app/api/webhooks/telegram-miles/route.ts`)**:
  - Recebe encaminhamentos (Forward) do boletim do grupo privado **LCM ALERTAS** no seu Bot pessoal, valida `x-telegram-bot-api-secret-token` e `TELEGRAM_ALLOWED_USER_IDS`, atualiza `pricing_rules` no Supabase e responde no próprio Telegram com o comparativo antes/depois.
- **Importador Manual & Ativação 1-Clique no `/admin` (`src/components/LcmMilesImporterCard.tsx`, `src/app/api/admin/miles-import/route.ts`, `src/app/admin/page.tsx`)**:
  - Card integrado abaixo da precificação no `/admin` para colar o boletim com prévia comparativa, aplicar na hora (+R$ 0,50) e registrar o webhook do Bot no Telegram em 1 clique.
  - Cobertura ampliada para **20 testes unitários** em `tests/core.test.ts`.

---

## [3.4.0] — 2026-12-06
### Adicionado (CRM de Demandas de Viagens, Pipeline de Emissão de Milhas & Remoção do PIX/PNR Fictício no Checkout)
- **Migration CRM de Demandas (`supabase/migrations/20261206233000_v3_4_travel_demands_crm.sql`, `src/lib/db.ts`, `src/lib/travelDemandCrm.ts`)**:
  - Evolução da tabela `public.orders` com `demand_status` (`SOLICITACAO_PENDENTE`, `SOLICITACAO_EM_ANDAMENTO`, `PENDENTE_PAGAMENTO`, `PAGAMENTO_REALIZADO`, `PEDIDO_FINALIZADO`, `CANCELADO`), `total_miles_required`, `passengers_count`, `origin_city`, `destination_city`, `miles_seller_name`, `miles_seller_email`, `emission_datetime`, `final_amount_brl`, `pix_key`, `pix_beneficiary`, `pix_copy_paste`, `crm_notes` e `whatsapp_payment_sent_at`.
- **Checkout Transparente de Solicitação de Viagem (`src/app/checkout/page.tsx`, `src/app/api/account/route.ts`)**:
  - Removida a geração imediata de PIX fictício e localizador falso ao finalizar a compra.
  - Agora exibe resumo completo da solicitação criada (protocolo `DEM-...`, status inicial **Solicitação Pendente**, timeline de 5 etapas, trecho, datas, valor estimado, economia e lista de passageiros).
- **Tela CRM Operacional Kanban/Lista (`/admin/crm`) & API (`/api/admin/demands`)**:
  - Nova página dedicada `/admin/crm` (com botão em destaque no `/admin`) com visão **Kanban (5 colunas)** e **Lista**, filtros por etapa/busca e drawer lateral de gestão.
  - Exibe automaticamente total de milhas, empresa aérea/voo, cidade origem/destino, datas ida/volta e todos os dados dos passageiros com botão de copiar 1 clique e botão individual **"Enviar Bilhete no Zap"** por passageiro.
  - Permite preencher **Total de Milhas**, **Valor de Compra das Milhas**, **Vendedor das milhas**, **E-mail do vendedor**, **Chave PIX do Vendedor das Milhas** (com botão copiar e cálculo ao vivo do Lucro Líquido Real), **Data/hora da emissão**, **Localizador Oficial (PNR)**, **Valor Final ao Cliente** e **PIX Sing Viagens**, com compartilhamento direto para o **Telegram** (`t.me/share/url`, Web Share API nativa e Copiar Texto levando total de milhas + valor de compra das milhas + dados do voo/passageiros) e botão **"Gerar WhatsApp (Localizador + PIX) & Mudar p/ Pendente Pagamento"**.
  - Linha do tempo na `/conta` atualizada para refletir as 5 etapas reais e exibir Voucher/PNR somente após emissão oficial.
  - Cobertura ampliada para **19 testes unitários** em `tests/core.test.ts`.

---

## [3.3.0] — 2026-12-06
### Adicionado (Partner API v1, Segurança por Chaves SHA-256, Onboarding por E-mail, WhatsApp Obrigatório & Swagger UI)
- **Segurança & Chaves de API (`src/lib/partnerApiAuth.ts`, `src/app/api/admin/api-keys/route.ts`, `supabase/migrations/20261206222000_v3_3_partner_api_keys_and_onboarding.sql`)**:
  - Nova tabela `public.api_keys` (RLS ativo, acesso revogado para `anon`/`authenticated`) armazenando apenas o hash **SHA-256** das chaves `sk_sing_...`, escopos granulares (`users:write`, `passengers:write`, `flights:search`), contador de uso e rate limit por minuto (`HTTP 429`).
  - Aceita autenticação via `x-sing-api-key`, `x-api-key` ou `Authorization: Bearer sk_sing_...`, além de chave de ambiente opcional `SING_PARTNER_API_KEY`.
  - Nova **Seção 11 no `/admin`** (`AdminV3ModulesPanel.tsx`) para gerar chaves (exibição única com botão copiar), revogar/reativar, excluir e abrir o Swagger em 1 clique.
- **Flag `created_via_api` & Cadastro em Lote com Administrador Titular (`src/app/api/v1/users/batch/route.ts`, `src/app/api/v1/users/[email]/passengers/route.ts`, `src/lib/db.ts`)**:
  - Adicionadas colunas `created_via_api`, `external_source`, `api_onboarding_token` e `api_onboarding_expires_at` em `public.users`, e `created_via_api` + `external_source` em `public.frequent_passengers` e `public.search_history`.
  - `POST /api/v1/users/batch` valida de 1 a 50 integrantes exigindo **exatamente 1 `isGroupAdmin: true`** (criado como titular `CUSTOMER`, nunca `ADMIN` da plataforma) e **celular/WhatsApp (`phone`) obrigatório em TODOS os integrantes** para envio individual dos dados da passagem aérea.
  - **Chaves únicas & comportamento não-destrutivo**: conta do administrador identificada por **`email`** (se já existir, **não é recriada** nem reenvia onboarding — `adminStatus: EXISTING`); passageiros frequentes identificados por **`adminEmail + cpf`** (os que já existem ficam `EXISTING` e apenas os CPFs faltantes são criados como `CREATED`).
- **Onboarding Seguro por E-mail & Ativação na `/conta` (`src/lib/alertNotifier.ts`, `src/app/api/account/route.ts`, `src/app/conta/page.tsx`)**:
  - Dispara automaticamente e-mail HTML (via `RESEND_API_KEY`) e aviso opcional no WhatsApp com link único válido por **72 horas** (`/conta?onboarding_token=...`), onde o administrador do grupo escolhe **definir sua senha** ou **vincular Google / ID Apple** (`VALIDATE_ONBOARDING_TOKEN` + `COMPLETE_API_ONBOARDING`).
- **Pesquisa Automática de Voos com Retorno no WhatsApp (`src/app/api/v1/flights/search/route.ts`, `src/lib/alertNotifier.ts`)**:
  - Exige obrigatoriamente **`adminEmail`** (administrador já cadastrado) e **`passengerCpfs`** (1 a 9 CPFs cadastrados na carteira daquele administrador), derivando automaticamente **Adultos (12+), Crianças (2–11) e Bebês (0–1)** pela data de nascimento na data do voo.
  - Executa a cotação unificada de Ida (e Volta, quando `ROUND_TRIP`), grava no `search_history` com `created_via_api: true` e dispara automaticamente o resumo dos melhores valores e economia para o WhatsApp do administrador (`WHATSAPP_WEBHOOK_URL` + `formattedMessage` e `whatsappDeepLink`).
- **Documentação Swagger / OpenAPI 3.1 Interativa (`src/lib/openApiSpec.ts`, `src/app/api/docs/openapi.json/route.ts`, `src/app/api-docs/page.tsx`)**:
  - Especificação OpenAPI 3.1.0 completa em `/api/docs/openapi.json` e interface interativa Swagger UI em `/api-docs` cobrindo `/api/v1/health`, `/api/v1/users/batch`, `/api/v1/users/{email}/passengers` e `/api/v1/flights/search`.
  - Cobertura ampliada para **18 testes unitários** em `tests/core.test.ts`.

---

## [3.2.0] — 2026-12-06
### Melhorado (Proteção de Login em Buscas Pagas, Ida e Volta Separadas por Trecho/Passageiro e Filtro de Assentos)
- **Autenticação obrigatória para buscas em APIs cobradas (`src/app/api/flights/search/route.ts`, `src/components/FlightSearchExperience.tsx`)**:
  - Buscas com `allowLiveCreditSpend: true` sem sessão `HttpOnly` válida retornam `HTTP 401` (`requiresAuth: true`) com **0 créditos consumidos**, exibindo CTA direto para `/conta?redirect=/pesquisa?...` preservando origem, destino e datas.
- **Separação real de Ida e Volta + Precificação por Trecho e por Passageiro (`src/lib/economilhaService.ts`, `src/lib/apiViagensService.ts`, `src/lib/flightGateway.ts`, `src/components/FlightSearchExperience.tsx`, `src/app/checkout/page.tsx`, `src/app/api/account/route.ts`)**:
  - Gateway retorna `offers` (Ida) e `returnOffers` (Volta) com `priceScope: "PER_LEG"`, horários, conexões e números de voo reais de cada trecho, eliminando o reaproveitamento dos cards da ida na etapa de volta e removendo placeholders `LA—`/`AD—` no comparativo "Mesmo Voo".
  - Cards informam explicitamente preço **por trecho e por passageiro** (e total do trecho para múltiplos viajantes); o painel lateral e o checkout somam **Ida + Volta** com validação server-side de ambos os `offerId`s.
- **Disponibilidade de Assentos & Isolamento por Passageiros (`src/lib/flightEngine.ts`, `src/lib/economilhaService.ts`, `src/lib/apiViagensService.ts`, `src/lib/flightGateway.ts`)**:
  - Leitura de `availableSeats` (EconoMilha) e `available_seats`/`seats_available`/`seats` (APIVIAGENS), descartando trechos com menos vagas do que `adultos + crianças` (bebês de colo 0–1 ano não ocupam assento).
  - Interseção persistente no Supabase (`flight_leg_inventory`) agora valida composição exata de passageiros (`ADT/CHD/INF`) e grava o trecho de volta separadamente.
  - Selo visual **"Restam X assentos nesta tarifa"** quando a Cia reporta até 5 vagas; cobertura ampliada para **15 testes unitários** em `tests/core.test.ts`.
- **Nova Página Radar de Preços & Melhores Datas (`/radar`) + Consumo Real no Admin (`src/app/radar/page.tsx`, `src/components/PriceRadarExperience.tsx`, `src/app/api/flights/history/route.ts`, `src/components/AdminV3ModulesPanel.tsx`)**:
  - Página dedicada `/radar` (acessível no menu como **"Melhores Datas"**) integrada ao contrato oficial `GET /intelligence/flights/history` (suportando chave dedicada `ECONOMILHA_HISTORY_API_KEY` ou a mesma `ECONOMILHA_API_KEY`), com preço de referência por trecho/passageiro, avaliador "Vale a pena emitir agora?", Top 5 datas mais baratas com filtro por mês, ranking por companhia e evolução mensal — sem expor nomes de fornecedores externos ao cliente final.
  - Seção 5 do `/admin` atualizada para exibir **Créditos Consumidos (Real)** e **Consumo real por companhia** (`usageByCompany`) vindos diretamente de `GET /quota`.
- **Cadastro Manual Prioritário com Qualquer E-mail (`src/app/conta/page.tsx`, `src/app/api/account/route.ts`, `src/components/FlightSearchExperience.tsx`)**:
  - Formulário de login e criação de conta por e-mail/senha + dados pessoais (Nome, Sobrenome, Data de Nascimento, CPF com máscara, Celular, Senha + Confirmar Senha e Passaporte opcional) movido para destaque principal em `/conta`, aceitando qualquer provedor de e-mail (`Outlook`, `Hotmail`, `UOL`, `Yahoo`, corporativo, `Gmail`) com ativação e sessão `HttpOnly` imediatas; Google e ID Apple mantidos como opção secundária sem dados pré-preenchidos, e atalhos com senha de teste removidos da tela pública.
- **Gestor de Alertas Automáticos de Preço no `/admin` via MCP EconoMilha (`src/lib/economilhaAlertsService.ts`, `src/app/api/admin/economilha-alerts/route.ts`, `src/components/AdminV3ModulesPanel.tsx`)**:
  - Seção 10 no `/admin` conectada diretamente a `https://mcp.economilha.com/mcp` (`list_alerts`, `create_alert`, `update_alert`, `delete_alert`), exibindo vagas (`X/10`), criação de alertas com até 7 datas por rota (milhas ou R$), pausar/retomar e excluir, com proteção `requireAdmin` e **16 testes unitários** passando.

---

## [3.1.0] — 2026-12-06
### Adicionado (Inteligência de Cias por Trecho, Calibragem EconoMilha OpenAPI 3.1 e Indexação Mensal Automática)
- **Motor de Inteligência de Rotas (`src/lib/routeIntelligence.ts`, `src/app/api/intelligence/routes/route.ts`, `supabase/migrations/20261206174500_add_route_airline_intelligence.sql`)**:
  - A cada busca real (APIVIAGENS ou EconoMilha), registra quais companhias aéreas/programas efetivamente retornaram voos na rota (`Origem → Destino`) e quais retornaram vazios.
  - Nas pesquisas seguintes do mesmo trecho (por 7 dias até re-sondagem automática ou manual no `/admin`), filtra automaticamente os provedores para consultar somente as companhias ativas no trecho, reduzindo consumo de créditos e latência.
- **Calibragem EconoMilha OpenAPI 3.1 + Cruzamento com Tarifa Real da Cia + Margem 50% (`src/lib/economilhaService.ts`, `src/lib/flightGateway.ts`)**:
  - Contratos ajustados para `GET /quota`, `POST /flights/search` (`responseFormat: "PARSED"`, 1 programa por chamada com `Promise.allSettled` e timeout de 65s) e `GET /intelligence/flights/history` com header `Accept: application/vnd.economilha.v1+json`.
  - Seleção balanceada (Top 5 mais baratos por programa), soma justa de Ida + Volta (`OUTBOUND` + menor `RETURN`) e re-precificação no modo Híbrido cruzando milhas da EconoMilha com a tarifa comercial real da Cia (`tarifado` APIVIAGENS) aplicando o percentual parametrizado no `/admin` (`50%`).
- **Indexação Automática de 1 Mês em 1 Chamada (`src/lib/monthlyCrawlerService.ts`, `src/components/FlightSearchExperience.tsx`)**:
  - `ensureMonthlyCalendarIndexedForRoute` garante a indexação dos 30/31 dias do mês via `multitrecho` (mesmo custo de 1 data = 25 créditos na APIVIAGENS, com cache de 12h) e exibe na `/pesquisa` tanto a janela de **7 dias próximos** quanto as **3 datas mais baratas do mês**.

---

## [3.0.0] — 2026-12-06
### Adicionado (Blindagem de Segurança, Integração EconoMilha API v1, SEO `/shows/[slug]`, Cupons, Timeline PNR, Fase 2 Grupos & Testes)
- **Integração Multi-Provedor com EconoMilha API v1 (`src/lib/economilhaService.ts`, `src/lib/flightGateway.ts`, `src/app/api/flights/history/route.ts`, `src/app/api/economilha/status/route.ts`)**:
  - Conexão oficial preparada para `https://api.economilha.com` com autenticação via header `x-api-key` e padrão JSON `camelCase` (operando em modo `LIVE` com chave ou `SANDBOX` determinístico).
  - Orquestrador unificado (`HYBRID` / `APIVIAGENS` / `ECONOMILHA`) com deduplicação de voos preservando `offer_id` da APIVIAGENS e banner de **Histórico de Preços EconoMilha** (`lowest`, `average`, `trend`) na busca de passagens (`FlightSearchExperience.tsx`).
  - Destaque de **Mix de Companhias** na combinação Ida + Volta com companhias diferentes.
- **Blindagem de Segurança & Prontidão para Produção (`src/lib/authSession.ts`, `src/app/api/account/route.ts`, `src/app/api/admin/pricing/route.ts`, `src/app/api/portal/route.ts`, `src/app/api/payments/webhook/route.ts`, `supabase/migrations/20261206120000_v3_security_rls_and_coupons.sql`)**:
  - Sessões autenticadas via cookie `HttpOnly` assinado (`HMAC-SHA256`), hash de senhas com `scrypt` + salt (com migração transparente de contas antigas) e ação `LOGOUT`.
  - Proteção de rotas server-side (`requireAuth` / `requireAdmin`), remoção do vazamento de `verificationCodeHint` em produção e bloqueio da sobrescrita de senha do admin no `REGISTER`.
  - Validação server-side do preço da oferta em cache e do cupom no `CREATE_ORDER`, correção de `age_group` (`INF`/`CHD`/`ADT`) e `gender` por passageiro, suporte a `SUPABASE_SERVICE_ROLE_KEY` e validação HMAC `x-signature` no webhook do Mercado Pago.
- **Conversão, Pós-Venda & Fase 2 (`src/app/shows/[slug]/page.tsx`, `src/components/GroupQuoteAndHotelsCard.tsx`, `src/app/api/coupons/route.ts`, `src/app/checkout/page.tsx`, `src/app/conta/page.tsx`, `src/components/AdminV3ModulesPanel.tsx`, `src/lib/alertNotifier.ts`)**:
  - Páginas dinâmicas de SEO `/shows/[slug]` com JSON-LD `MusicEvent`, buscador pré-preenchido, curadoria de **Hospedagens Próximas à Arena** e formulário de **Cotação de Grupos & Excursões (4+ passageiros)** com link dividido.
  - Cronômetro regressivo de validade da tarifa (`50 min`) e **Cupons de Desconto** validados no servidor no `/checkout`.
  - **Linha do Tempo Visual do Pedido** + consulta ao vivo de **Status PNR** (0 créditos) na `/conta` e disparo automático de confirmação/Voucher HTML por e-mail (Resend) e WhatsApp.
  - Novo painel modular `AdminV3ModulesPanel` no `/admin` (monitoramento EconoMilha + testador de histórico, gestão de cupons e leads de grupos).
- **Testes Automatizados (`tests/core.test.ts`, `npm test`)**:
  - Cobertura unitária nativa em Node Test Runner para autenticação/sessão, validação CPF/passaporte, fórmula milheiro+spread, cupons, parser EconoMilha e slugs SEO.

---

## [2.10.3] — 2026-11-15
### Adicionado (Isolamento por Ocupação na Interseção e Consulta Incremental de Provedores)
- **Ocupação (`ADT/CHD/INF`) na chave de interseção (`src/lib/apiViagensService.ts`)**:
  - `outboundLegKey` e `inboundLegKey` agora incluem `ADT:<n>_CHD:<n>_INF:<n>`, evitando que buscas com quantidades diferentes de adultos/crianças/bebês compartilhem o mesmo cache de trecho.
- **Consulta Incremental de Provedores Faltantes (`partialEntry` + `providersToQuery`)**:
  - Ao expandir uma busca já em cache (ex.: de **1 Créd. (Tarifado)** para **Smart (Top 3)** ou de **Smart (Top 3)** para **Completo / Incluir agora**), o serviço consulta na APIVIAGENS **apenas os provedores faltantes** (ex.: só `azul`), mescla as ofertas com o cache existente sem duplicatas e preserva o cache anterior mesmo se o novo provedor retornar vazio.

---

## [2.10.2] — 2026-11-15
### Adicionado (Visibilidade de Cias Elegíveis Poupadas e Alerta de Hub Azul em `/pesquisa`)
- **Indicador de Provedores Elegíveis fora do Filtro (`src/components/FlightSearchExperience.tsx`)**:
  - A barra de telemetria agora exibe os provedores elegíveis da rota que foram poupados pelo modo ativo (`Elegíveis fora do filtro`, ex.: `AZUL` no modo **Smart (Top 3)** ou `LATAM/SMILES/AZUL` no modo **1 Créd. (Tarifado)**), mantendo a economia padrão de créditos.
  - Quando a busca envolve hubs principais da Azul (`VCP`, `CNF`, `REC`) ou já aparece oferta Azul no tarifado, exibe o destaque **"★ Rota c/ presença forte da Azul"** com o atalho **"Incluir agora"** para consultar o modo completo em 1 clique.

---

## [2.10.1] — 2026-11-15
### Corrigido (Validação de Provedores e `isLiveData` no Cache de Interseção da APIVIAGENS)
- **Cobertura de Provedores em `isEntryValidForRequest` (`src/lib/apiViagensService.ts`)**:
  - Ao alternar entre modos de consumo (`1 Créd. (Tarifado)`, `Smart (Top 3)` ou `Completo`), o cache ativo e a interseção de trecho (`outboundLegKey` / `flight_leg_inventory`) agora verificam se `entry.providers` cobre todos os `routeSelection.queriedProviders` solicitados pela estratégia atual, evitando que uma busca anterior somente `tarifado` impeça a consulta aos demais provedores (`latam`, `smiles`, `azul`).
- **Flag `isLiveData` na leitura do Supabase (`fetchFlightIntersectionFromSupabase`)**:
  - Passou a propagar `isLiveData: bestLeg.source_type === "APIVIAGENS_LIVE"` e agregar todos os `providers` do mesmo `source_type`, impedindo que registros simulados (`SING_HYBRID_ENGINE`) sejam reutilizados quando o usuário marca **API Real (APIVIAGENS)**.

---

## [2.10.0] — 2026-11-15
### Adicionado (Fluxo Ida e Volta em 2 Etapas, Ícones de Bagagem e Inclusão de Bagagens Extras/Especiais)
- **Seleção Ida e Volta com Resumo Lateral Direito (`src/components/FlightSearchExperience.tsx`, `src/app/checkout/page.tsx`)**:
  - Ao buscar **Ida e Volta**, clicar no voo de **Ida** exibe o resumo da Ida na lateral direita e aguarda a escolha do voo de **Volta** (sem solicitar dados de passageiros antes de fechar todos os trechos).
  - Após selecionar **Ida e Volta** (ou **Somente Ida**), o painel lateral direito exibe todos os detalhes dos voos selecionados, o cálculo final da compra e libera o botão **"Ir para Dados dos Passageiros"**.
- **Ícones Visuais de Bagagem na Passagem + Adição de Bagagem Despachada e Especial (`src/lib/flightEngine.ts`, `src/components/FlightSearchExperience.tsx`)**:
  - Criada a estrutura `baggagePolicy` (`FlightBaggagePolicy`) em `FlightOfferResult` exibindo em ícones claros em cada card de passagem: **Bolsa Pessoal**, **Mala Pequena 10kg** e **Mala Despachada 23kg** (com selo verde/dourado quando inclusa ou ícone com **X vermelho** quando não inclusa).
  - Após fechar todos os trechos no resumo lateral, quando permitido pela tarifa, o cliente pode incluir **Malas Despachadas Extras (23kg)** e **Bagagens Especiais** (instrumento musical, equipamento esportivo, etc.), recalculando o valor final antes de seguir para o checkout.
- **Correção de Tipagem TypeScript (`src/app/api/account/route.ts`)**:
  - Adicionados os campos opcionais de perfil de passageiro (`firstName`, `lastName`, `birthDate`, `cpf`, `passport`) no objeto `syncedUser` de retorno do OAuth do Supabase.

---

## [2.9.3] — 2026-11-15
### Adicionado (Validação e Confirmação Obrigatória de E-mail no Cadastro de Usuário)
- **Fluxo de Confirmação de E-mail na Criação de Conta (`src/app/conta/page.tsx`, `src/app/api/account/route.ts`, `src/lib/db.ts`, `supabase/migrations/20261115060500_add_email_verification_to_users.sql`)**:
  - Adicionadas as colunas `email_verified`, `verification_code` e `verified_at` em `public.users`.
  - Ao se cadastrar por e-mail/senha, o sistema dispara o e-mail de confirmação via Supabase Auth (`/auth/v1/signup`), gera um código de 6 dígitos e direciona o usuário para a etapa **"Confirme seu E-mail para Ativar a Conta"** (permitindo confirmar pelo link recebido no e-mail ou digitando o código de 6 dígitos, além de botão para reenviar o e-mail).
  - Tentativas de login em contas ainda não confirmadas são bloqueadas e direcionadas para a tela de confirmação de e-mail.

---

## [2.9.2] — 2026-11-15
### Corrigido (Isolamento de Dados e Ocultação de Dashboards, Passageiros e Históricos antes do Login e após Logout)
- **Proteção de Dados Vinculados à Conta em `/conta`, `/login`, `/checkout` e `/admin` (`src/app/conta/page.tsx`, `src/app/api/account/route.ts`, `src/app/checkout/page.tsx`, `src/app/admin/page.tsx`)**:
  - Antes do login ou ao clicar em **"Sair"**, todos os estados de sessão (`user`, `searchHistory`, `orders`, `frequentPassengers`) são limpos e **nenhuma informação de dashboard, lista de passageiros frequentes, histórico de pesquisas ou compras é exibida**.
  - Na API `GET /api/account`, removidos os *fallbacks* de demonstração que exibiam dados de outros usuários quando a conta não possuía buscas ou pedidos: cada usuário visualiza estritamente os seus próprios registros.
  - No `/checkout`, os dados de titular e passageiros frequentes só são pré-carregados quando o usuário está autenticado.
  - No `/admin`, a página bloqueia a exibição do dashboard gerencial caso o usuário não esteja autenticado como Administrador.

---

## [2.9.1] — 2026-11-15
### Adicionado (Replicação Automática dos Dados do Cadastro de Usuário para Passageiro Frequente)
- **Formulário Unificado de Cadastro de Conta + Perfil de Passageiro (`src/app/conta/page.tsx`, `src/app/api/account/route.ts`, `src/lib/db.ts`, `supabase/migrations/20261115055800_add_passenger_fields_to_users_and_replicate.sql`)**:
  - Ao cadastrar uma nova conta (tanto na aba **"Criar Conta + Passageiro"** quanto no modal **Google / ID Apple**), o sistema solicita os mesmos dados de passageiro aéreo (**Nome\***, **Sobrenome\***, **Data de Nascimento\***, **CPF\***, **E-mail\***, **Celular opcional** e **Passaporte opcional**) e replica automaticamente o titular em `public.frequent_passengers` para seleção imediata com 1 clique nas compras de passagens.

---

## [2.9.0] — 2026-11-15
### Adicionado (Cadastro Ilimitado de Passageiros Frequentes na Conta e Seletor / Cadastro na Hora no Checkout)
- **Tabela `public.frequent_passengers` no Supabase PostgreSQL (`supabase/migrations/20261115054600_add_frequent_passengers_table.sql`, `src/lib/db.ts`, `src/app/api/account/route.ts`)**:
  - Criada a estrutura de persistência ilimitada por conta (`user_email`) armazenando **Nome** (`first_name` — obrigatório), **Sobrenome** (`last_name` — obrigatório), **Data de Nascimento** (`birth_date` — obrigatório), **CPF** (`cpf` — obrigatório), **E-mail** (`email` — opcional), **Celular** (`phone` — opcional) e **Passaporte** (`passport` — opcional).
- **Gestão Completa de Passageiros Frequentes em Minha Conta (`src/app/conta/page.tsx`)**:
  - Nova seção **"Cadastro de Passageiros Frequentes (Sem Limites por Conta)"** no painel do usuário permitindo visualizar, adicionar, editar e excluir passageiros salvos a qualquer momento.
- **Seleção com 1 Clique ou Cadastro na Hora no Checkout (`src/app/checkout/page.tsx`, `src/components/TicketVoucherModal.tsx`)**:
  - Em cada slot de passageiro (`Passageiro #1`, `Passageiro #2`, etc.), o cliente pode escolher um **Passageiro Frequente já cadastrado** (preenchendo automaticamente Nome, Sobrenome, Data de Nascimento, CPF, E-mail, Celular e Passaporte) ou escolher **"➕ Cadastrar novo passageiro na hora"**, salvando-o com 1 clique ou automaticamente ao emitir o bilhete.

---

## [2.8.0] — 2026-11-15
### Adicionado (Gateway de Otimização de Custos APIVIAGENS, Cache Negativo e Indexação Mensal por Interseção)
- **Gateway Inteligente APIVIAGENS (`src/lib/apiViagensService.ts`, `docs/06-OTIMIZACAO-APIVIAGENS-E-INDEXACAO-MENSAL.md`)**:
  - Integração completa com `https://api.apiviagens.com.br` (`/v1/account`, `/v1/flights`, `/v1/airfares`, `/v1/airfares/book`, `/v1/airfares/booking/{locator}`) calibrada com os limites reais da conta (`credits_per_search: 25`, `max_concurrent: 5`).
  - **Roteador Inteligente de Malha Aérea (`selectOptimalProvidersForRoute`)**: Bloqueia automaticamente chamadas para programas que não operam a rota pesquisada (ex.: bloqueia `tap`, `aadvantage` e `azulpelomundo` em voos domésticos brasileiros, economizando de 75 a 100 créditos por busca).
  - **Cache Ativo de 50 Minutos + Coalescing + Cache Negativo de 15 Minutos**: Preserva o `offer_id` dentro da validade de ~1h para reserva gratuita em `/v1/airfares/book`, desduplica requisições concorrentes e memoriza por 15 minutos provedores que retornaram `"Sem resultado"` / `"timeout"` (custo zero na API, mas poupando 15s de espera e slots de concorrência).
  - **Parser Real Calibrado (`normalizeLiveApiViagensToOffers`)**: Desempacota `payload.providers[provider].list_flights.departure`, horários ISO `main_path`, trechos `complete_path` (`LA3378`), `duration` e `raw_pricing` (`miles` + `tax_amount`).
- **Estrutura de Dados de Inventário Atômico & Indexação por Interseção Mensal (`supabase/migrations/20261115012000_flight_inventory_intersection_index.sql`, `src/lib/apiViagensService.ts`)**:
  - Migration aplicada oficialmente no Supabase (`lbbjgxvbjbsoaglsccun`): tabelas `public.flight_leg_inventory` (com índices B-Tree compostos por rota/data/mês e índice GIN em `path_airports` para conexões) e `public.monthly_fare_calendar` (30/31 dias do mês `YYYY-MM` para cada par `Origem -> Destino`), além da função SQL `public.query_flight_intersection`.
  - O `apiViagensService.ts` agora consulta `rpc/query_flight_intersection` no Supabase em caso de *cold start* da memória e persiste automaticamente cada trecho atômico (`fetchFlightIntersectionFromSupabase` & `persistLegInventoryToSupabase`) para reaproveitamento compartilhado entre instâncias Serverless.
- **Painel Visual de Consumo e Faixa Deslizante de 7 Dias na UI (`src/components/FlightSearchExperience.tsx`, `src/app/admin/page.tsx`, `src/app/api/flights/search/route.ts`, `src/app/api/apiviagens/book/route.ts`, `src/app/api/apiviagens/account/route.ts`)**:
  - Exibe na tela de pesquisa o status do Cache/Gateway, os programas consultados vs. poupados, seletor de Modo de Consumo (`1 Créd. / Smart / Completo`) e faixa de **7 dias centrada na data do usuário** (`3 dias antes • Sua data • 3 dias depois`, inclusive na virada de mês), sinalizando a tarifa mais barata (`★ Mais barata`) e recalculando os 7 dias ao selecionar outra data.
  - Adicionado no `/admin` o painel **Gateway APIVIAGENS — Monitoramento de Saldo & Economia** (`GET /api/apiviagens/account`, 0 créditos), exibindo saldo real em créditos e R$, custo por resultado, concorrência máxima e total poupado pelo cache/interseção.
  - Calibrado o *parser* `normalizeLiveApiViagensToOffers` para o contrato real de `/v1/airfares` (`outbound[]`, `legs[].depart_at`/`arrive_at`, `duration_minutes`, `segments[].baggage`, `price.total` e `id` como `offer_id`).
- **Alimentador Mensal de Custo Fixo & Amostragem Multitrecho (`src/lib/monthlyCrawlerService.ts`, `src/app/api/apiviagens/monthly-sync/route.ts`, `src/app/admin/page.tsx`)**:
  - Criado o serviço `crawlAndPopulateMonthlyCalendar` para pré-aquecer os 30/31 dias do mês (`monthly_fare_calendar`) a custo zero (`FIXED_COST_SEASONAL_FEED`) ou com 6 âncoras reais do mês em 1 única requisição `/v1/airfares?trip_type=multitrecho` (25 créditos = R$ 0,25 para o mês inteiro).
  - Adicionado controle direto no `/admin` para pré-aquecer qualquer rota/mês no Supabase.

---

## [2.7.0] — 2026-11-15
### Adicionado (4 Módulos Operacionais do Portal Geral: Passageiros ANAC no Checkout, Voucher PDF, Vitrine de Shows no Admin e Central de Alertas/Leads)
- **1. Checkout Completo com Dados Individuais de Passageiros (`src/app/checkout/page.tsx`, `src/app/api/account/route.ts`)**:
  - Geração dinâmica de campos para cada passageiro da busca (Adultos, Crianças e Bebês) coletando **Nome Completo conforme documento**, **CPF/Passaporte** e **Data de Nascimento**, além do **CPF do Pagador**, salvando tudo em `public.orders.passengers_details` no Supabase.
- **2. Voucher / E-Ticket Oficial para Impressão e PDF (`src/components/TicketVoucherModal.tsx`, `src/app/conta/page.tsx`, `src/app/checkout/page.tsx`)**:
  - Modal de **Bilhete Eletrônico Oficial Sing Viagens** com emblema da marca, Código Localizador (`PNR`), resumo do voo, tabela nominal de passageiros com documento, recibo financeiro com economia gerada e botão **"Imprimir / Salvar Voucher em PDF"** (`window.print()`).
- **3. Vitrine Dinâmica de "Próximos Shows & Festivais" Gerenciada pelo Admin (`src/components/PortalShowsAndAlertSection.tsx`, `src/app/api/portal/route.ts`, `src/app/admin/page.tsx`)**:
  - Nova tabela `public.featured_shows` no Supabase exibindo na Home os grandes shows/festivais do momento com botão direto **"Buscar Voo para este Show"**, e painel no `/admin` para cadastrar novos shows ou ocultar/ativar eventos na vitrine.
- **4. Captação de Leads / "Alerta de Passagem para o Meu Show" + Botão WhatsApp Flutuante (`src/components/WhatsAppFloatingButton.tsx`, `src/app/admin/page.tsx`)**:
  - Nova tabela `public.price_alerts` no Supabase onde fãs cadastram alertas de queda de preço para seus shows e a equipe Sing visualiza no `/admin` com botão de 1 clique **"Chamar no WhatsApp"** já com a mensagem personalizada preenchida.

---

## [2.6.0] — 2026-11-15
### Adicionado (Dashboard do Usuário e Dashboard Gerencial do Admin por Período)
- **Dashboard do Usuário (`src/app/conta/page.tsx`)**:
  - Exibe no topo da área logada os 4 indicadores consolidados do cliente: **Pesquisas Realizadas**, **Passagens Adquiridas**, **Custo via Companhias Aéreas vs. Custo via Sing Viagens** (com barra comparativa visual proporcional) e **Valor Total Economizado (`R$` e `%`)**.
  - Adicionado botão para cancelar ou reativar reserva diretamente no histórico de compras, refletindo os cálculos em tempo real no Supabase.
- **Dashboard do Administrador por Período Informado (`src/app/admin/page.tsx`, `src/app/api/admin/pricing/route.ts`, `supabase/migrations/20261115003100_add_dashboard_metrics_and_cancellation_support.sql`)**:
  - Adicionado filtro de período (`Data Inicial` até `Data Final` + atalhos de `7 dias`, `30 dias` e `Todo o Período`).
  - Exibe os 4 indicadores gerenciais do período: **1. Quantidade de Pesquisas e Taxa de Conversão (`%`)**, **2. Passagens Compradas e Faturamento Sing (`R$`)**, **3. Lucro Líquido Realizado (`R$`), Margem de Lucro (`%`) e Custo Total de Milhas (`R$`)**, e **4. Cancelamentos no Período (Quantidade, `%` e Volume Cancelado em `R$`)**, acompanhados da tabela auditável de pedidos com ação de cancelamento/reativação em tempo real.

---

## [2.5.0] — 2026-11-15
### Adicionado (Login e Cadastro com Google, ID Apple e Administrador Master `donaldson.nunes@gmail.com`)
- **Login e Cadastro com Google, ID Apple e E-mail/Senha (`src/app/conta/page.tsx`, `src/app/login/page.tsx`, `src/app/api/account/route.ts`)**:
  - Implementados os fluxos de **"Continuar com Google"**, **"Continuar com ID Apple"** e cadastro/login por e-mail e senha integrados ao banco `public.users` e Supabase Auth (`lbbjgxvbjbsoaglsccun`).
- **Permissão de Administrador Master para `donaldson.nunes@gmail.com` (`supabase/migrations/20261115000200_add_oauth_and_admin_donaldson.sql`, `src/lib/db.ts`, `src/components/Navbar.tsx`)**:
  - O e-mail **`donaldson.nunes@gmail.com`** foi cadastrado e protegido via *trigger* no PostgreSQL do Supabase com a role **`ADMIN`**.
  - O botão **Admin** na barra de navegação superior agora fica visível exclusivamente quando logado como Administrador (`donaldson.nunes@gmail.com`), ocultando-o para visitantes comuns.

---

## [2.4.4] — 2026-11-14
### Corrigido (Alinhamento e Contenção da Barra de Navegação Superior)
- **Ajuste de Espaçamento e Remoção de Botão Duplicado na Navbar (`src/components/Navbar.tsx`)**:
  - Unificado o link repetido (*"Buscar Passagens"* / *"Pesquisar Voos"*) no botão principal em cobre à direita (**"Buscar Passagens"**) e compactado o rótulo de *"Passagens para Shows & Destinos"* para **"Shows & Destinos"**, garantindo que todos os itens fiquem 100% contidos dentro da moldura escura do cabeçalho sem transbordar na direita.

---

## [2.4.2] — 2026-11-14
### Adicionado (Ícone Oficial da Página / Favicon Baseado no Logo Sing)
- **Favicon e Símbolo Vetorial Fiel ao Logo (`src/app/icon.svg`, `public/icon.svg`, `src/app/layout.tsx`, `src/components/Navbar.tsx`)**:
  - Criado o ícone oficial da página (`icon.svg` e configuração `metadata.icons` no `layout.tsx`) reproduzindo fielmente o símbolo da marca Sing enviado (`logo.png`): fundo azul-petróleo escuro (`#172C3B` / `#0E1B24`), a fita dupla do **"S"** em cobre suave (`#BD9472`) e areia clara (`#E8E2D9`) subindo até o **avião dourado** no topo direito, acompanhado do **pin de localização** em cobre.

---

## [2.4.1] — 2026-11-14
### Adicionado (Visualização Clara de Conexões: Local, Horários e Tempo de Espera)
- **Detalhamento Visual de Conexões nos Resultados de Busca (`src/lib/flightEngine.ts` e `src/components/FlightSearchExperience.tsx`)**:
  - Na linha do tempo de cada voo, voos diretos recebem o selo verde *"Voo Direto • Sem paradas"* e voos com conexão exibem na própria linha a sigla do aeroporto de parada (ex.: `VCP`, `BSB`, `LIS`).
  - Adicionado um card de destaque imediato abaixo do horário nos voos com conexão mostrando:
    - **Onde é a parada**: Cidade e sigla do aeroporto (ex.: *Parada em Campinas (VCP)* ou *Brasília (BSB)*).
    - **Horário de chegada e saída na conexão** (ex.: *Chega às 17:35 e sai às 18:45*).
    - **Tempo de conexão em solo** destacado em badge (`Tempo de conexão: 01h 10m`) e indicação se há **troca de avião** ou **mesma aeronave**.

---

## [2.4.0] — 2026-11-14
### Adicionado (Integração Oficial com Banco de Dados Supabase PostgreSQL — Região São Paulo `sa-east-1`)
- **Criação e Provisionamento do Projeto Supabase (`sing-viagens-saas` / `lbbjgxvbjbsoaglsccun`)**:
  - Banco PostgreSQL provisionado na região `sa-east-1` (São Paulo, Brasil) para latência mínima junto à Vercel (`gru1`).
  - Migration inicial aplicada (`supabase/migrations/20261114225600_init_sing_viagens_schema.sql`) criando as tabelas:
    - `public.pricing_rules` (precificação por milheiro e spread por companhia aérea)
    - `public.users` (clientes e administradores)
    - `public.search_history` (histórico de pesquisas de passagens)
    - `public.orders` (reservas e localizadores PNR)
    - `public.external_api_logs` (tabela dedicada para armazenar payloads de requisição/resposta, status HTTP e tempo de resposta em milissegundos durante os testes de APIs externas de voos e milhas).
- **Persistência em Nuvem nas Rotas da Aplicação (`src/lib/db.ts`, `/api/admin/pricing`, `/api/flights/search`, `/api/account`)**:
  - Todas as pesquisas de voos, alterações de preço do milheiro no `/admin`, cadastros de clientes e reservas no `/checkout` agora gravam e consultam diretamente o banco PostgreSQL do Supabase em tempo real.

---

## [2.3.0] — 2026-11-14
### Alterado (Foco Comercial 100% em Passagens Aéreas para Shows & Limpeza de Jargões Técnicos)
- **Foco Exclusivo em Passagens Aéreas na Fase 1 (`src/data/siteContent.ts`, `src/components/FlightSearchExperience.tsx`, `src/app/page.tsx`, `src/app/servicos/*`)**:
  - Todas as páginas e Landing Pages de serviços (`/servicos` e `/servicos/[slug]`) foram revisadas para focar exclusivamente na conexão entre o cliente e seu show/evento/destino por meio de **passagens aéreas** (Shows e Festivais, Emissão Nacional e Internacional Comparada, Executiva & Cabines Premium, e Grupos/Equipes de Eventos).
  - Módulos de Hospedagens, Pacotes, Portfólio/Cases e Depoimentos/Reviews foram removidos da navegação e da vitrine ativa, ficando planejados para um segundo momento (Fase 2).
- **Remoção de Informações Técnicas e Jargões Internos (`Navbar.tsx`, `Footer.tsx`, `sobre/page.tsx`, `FlightSearchExperience.tsx`, `page.tsx`)**:
  - Removidos blocos técnicos de exibição de *Design Tokens / Paleta de Cores Hex* do rodapé e da página Sobre.
  - Removido o badge técnico `v2.0` ao lado da logomarca na barra de navegação e janelas de código/URL técnica na Home.
  - Removido o termo técnico `IATA` dos rótulos visíveis ao usuário no buscador e nos cards (substituído por *"De onde você vai sair?"* e *"Para onde você vai?"*, mantendo a busca inteligente por cidade ou código de 3 letras do aeroporto).

---

## [2.2.0] — 2026-11-14
### Adicionado
- **Preparação para Deploy em Produção & Documentação (`docs/05-GUIA-DE-DEPLOY-PRODUCAO.md` e `.gitignore`)**:
  - Inicialização do repositório Git local e criação do guia passo a passo para publicação via GitHub + Railway/Vercel com apontamento DNS no domínio da HostGator.

---

## [2.1.0] — 2026-11-14
### Alterado (Nomenclatura em Português & Motor de Precificação por Milheiro e Spread)
- **Nomenclatura 100% em Português (`src/components/FlightSearchExperience.tsx` e `src/app/page.tsx`)**:
  - Substituídas todas as abreviações em inglês (`Adt`, `Chd`, `ADT`, `CHD`) por **"Adulto / Adultos"**, **"Criança / Crianças"** e **"Bebê de colo"** em todo o seletor de viajantes, cards de resultados e simuladores.
- **Motor de Precificação por Milheiro + Margem sobre a Diferença (`src/lib/db.ts`, `src/lib/flightEngine.ts` e `src/app/admin/page.tsx`)**:
  - O retorno da API de voos agora processa simultaneamente o **preço em milhas** e o **valor comercial direto na Cia Aérea**.
  - Adicionado no Painel Admin (`/admin`) o cadastro do **Valor de Compra por Milheiro (`R$ / 1.000 milhas`)** individualizado para cada companhia aérea (`LATAM`, `GOL`, `AZUL`, `TAP`, `AMERICAN`, `AIRFRANCE`).
  - Implementada a fórmula oficial de **Margem de Lucro (`%`) sobre a Diferença (Spread)** entre o custo em milhas com taxas e o valor na companhia aérea (Exemplo: Custo Milhas c/ taxas = `R$ 1.000,00`, Preço na Cia = `R$ 1.500,00`, Margem Admin = `50%` da diferença → **Preço Final Sing = `R$ 1.250,00`**).

---

## [2.0.1] — 2026-11-14
### Corrigido
- **Hidratação React / Compatibilidade com Extensões de Navegador (`src/app/layout.tsx`)**:
  - Adicionado `suppressHydrationWarning` nas tags `<html>` e `<body>` para evitar alertas de *hydration mismatch* causados por extensões do navegador (como Scribe, Grammarly, tradutores, etc.) que injetam atributos (`data-scribe-recorder-ready="true"`) no DOM antes do carregamento do React.

---

## [2.0.0] — 2026-11-14
### Alterado (Evolução Principal Product Design — Estilo Linear, Stripe & Vercel)
- **Tipografia Oficial (`src/app/layout.tsx` & `tailwind.config.ts`)**:
  - Configuração das fontes **Plus Jakarta Sans** (headings com `tracking-tight`), **Inter** (corpo) e **JetBrains Mono** (siglas IATA, localizadores PNR, badges e tabelas de preço).
- **Navbar Flutuante com Glassmorphism (`src/components/Navbar.tsx`)**:
  - Barra flutuante em vidro fosco (`#09090B/85` + `backdrop-blur-xl` + `border-white/10`) e CTA com brilho em cobre no hover.
- **Hero de Alto Impacto + Mockup Interativo + Bento Grid + FAQ Accordion (`src/app/page.tsx` & `src/components/FaqAccordion.tsx`)**:
  - Hero com brilho radial sutil, badge em pílula, botões primário/fantasma, janela de dashboard simulado abaixo do Hero, barra de prova social em escala de cinza, Bento Grid assimétrico de 12 colunas e FAQ em acordeão interativo.
- **Motor de Pesquisa Passagens & Hospedagens (`src/components/FlightSearchExperience.tsx`)**:
  - Destaque visual automático para a **Opção Mais Recomendada Sing** (maior economia vs. Cia Aérea) e alternância interativa (toggle) entre Passagens Aéreas e vitrine de Hospedagens próximas a arenas de eventos.

---

## [1.2.0] — 2026-11-14
### Alterado (Refatoração UI/UX Clean & Minimalista)
- **Redesign do Cabeçalho (`src/components/Navbar.tsx`)**:
  - Fundo claro translúcido (`bg-white/90 backdrop-blur`), remoção da top-bar escura que sobrecarregava o topo, aplicação do **Símbolo Simplificado Sing** em miniatura (seguindo a diretriz de design do logo para tamanhos pequenos) e organização dos links em linha única (`whitespace-nowrap`) com menu dropdown *"Mais"* para evitar quebra de texto ou corte de botões.
- **Redesign da Home e do Buscador (`src/app/page.tsx` e `src/components/FlightSearchExperience.tsx`)**:
  - Hero centralizado e elegante com respiro visual, eliminando caixas duplicadas de logotipo.
  - Motor de pesquisa transformado em um card flutuante branco de bordas arredondadas (`rounded-3xl`) com controles em formato *pill*.
  - Resultados de voos refatorados com **Revelação Progressiva**: o comparativo com as cias aéreas fica limpo à direita e a composição detalhada do preço abre sob demanda ao clicar em *"Ver composição do preço"*.

---

## [1.1.0] — 2026-11-14
### Adicionado
- **Infraestrutura Docker & Containerização Completa**:
  - `Dockerfile`: Multi-stage build otimizado com `node:22-alpine` e Next.js `output: "standalone"`.
  - `docker-compose.yml`: Orquestração da aplicação (`singviagens-app` na porta `3000`) + banco de dados relacional (`singviagens-postgres` com PostgreSQL 16 Alpine na porta `5432`, healthcheck e volume persistente `singviagens_pgdata`).
  - `.dockerignore` e `.env.example`: Padronização de variáveis de ambiente para banco de dados e futuras chaves de APIs de cias aéreas/hotéis.
  - Atualização de `docs/03-ARQUITETURA-E-PRECIFICACAO.md` com a seção de arquitetura e comandos Docker.

---

## [1.0.0] — 2026-11-14
### Adicionado
- **Documentação Oficial (`/docs`)**:
  - `01-ESCOPO-DO-SISTEMA.md`: Mapeamento completo das páginas de conversão, confiança, fechamento, atração/legais, motor de pesquisa IATA, comparativo de cias aéreas, área do cliente e painel admin.
  - `02-IDENTIDADE-VISUAL-DESIGN-SYSTEM.md`: Definição oficial da paleta de cores (`#172C3B` Azul-petróleo profundo, `#BD9472` Cobre suave, `#E8E2D9` Areia clara) e diretriz de simplificação do símbolo para tamanhos pequenos.
  - `03-ARQUITETURA-E-PRECIFICACAO.md`: Arquitetura Next.js + TypeScript + Tailwind CSS e regras matemáticas de composição tarifária (ADT/CHD/INF) e markup parametrizado.
- **Inicialização da Plataforma SaaS**:
  - Estruturação completa das páginas principais, páginas de serviço individuais, buscador avançado de passagens e hospedagens, comparador lado a lado com cias aéreas, painel `/admin` de precificação e área `/conta` com login e histórico.
