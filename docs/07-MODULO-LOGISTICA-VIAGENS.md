# Módulo de Inteligência Logística para Viagens (v5.0.0)

## 1. Objetivo e Posicionamento
O **Módulo de Inteligência Logística** amplia o portal da **Sing Viagens e Turismo** para planejar viagens completas de **bandas, artistas, equipes técnicas e grandes eventos**, combinando automaticamente:
- **Trechos Aéreos** (reutilizando integralmente o motor atual `searchFlightsUnifiedGateway` e as cotações assistidas `assisted_quotes` sem alterar nenhum fluxo existente).
- **Trechos Terrestres** (`REGULAR_BUS`, `CHARTER_BUS`, `VAN_TRANSFER`, `CAR_RENTAL`), com suporte a fornecedores parceiros, cadastro de frota e cotações manuais/híbridas.
- **Aeroportos Alternativos por Raio** (padrão `200 km`, configurável `50–400 km`), essencial para cidades de grandes eventos sem aeroporto próprio (ex.: Barretos, Gramado, Jaguariúna, Balneário Camboriú, Caruaru).
- **Validação Separada de Passageiros vs. Bagagens/Instrumentos** (`m³` e `kg`), acionando automaticamente múltiplos veículos ou van de carga de apoio (**Cenário G**).

---

## 2. Arquitetura Independente e Desacoplada
O núcleo de domínio foi construído em `src/lib/logistics/` **100% independente de React/Next.js e de APIs externas específicas**:
- [types.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/types.ts): Tipos de domínio, cenários `A..G`, classificações de preço e metadados.
- [brazilAirportCoords.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/brazilAirportCoords.ts): Catálogo georreferenciado de 75+ aeroportos hubs/regionais e 37 cidades-evento brasileiras para fallback determinístico offline.
- [geoService.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/geoService.ts): Geocodificação (Nominatim OpenStreetMap c/ timeout 4s + fallback catálogo), busca de aeroportos alternativos por raio (Haversine) e cálculo rodoviário (OSRM c/ timeout 4s + fallback Haversine × 1,28). Mapas fornecem **apenas geografia/tempo** — nunca inventam preços.
- [capacityEngine.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/capacityEngine.ts): Cálculo de demanda total (`pax`, `malas`, `m³`, `kg`) e alocação mínima de veículos (único, múltiplos ou passageiros + van de carga).
- [costEngine.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/costEngine.ts): Motor de custos para os 6 modelos de precificação (`PER_LEG`, `PER_DAY`, `PER_KM`, `PER_VEHICLE`, `PER_PASSENGER`, `FIXED_PACKAGE`), com **prevenção estrita de dupla contagem** (`includesFuel`, `includesTolls`, `includesParking`, `includesRoundTrip`), detecção de expiração (`validUntil`) e regra absoluta: **ausência de preço ou cotação vencida nunca vira R\$ 0 e nunca é recomendada**.
- [scenarioOptimizer.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/scenarioOptimizer.ts): Geração, validação de janela horária (`eventArrivalDeadline` + `connectionBufferMinutes`), alertas obrigatórios de instrumentos em cias aéreas, classificação estrita (`CONFIRMED` | `QUOTED` | `ESTIMATED` | `PENDING`) e ranking pelo **menor custo operacionalmente viável**.
- [logisticsDb.ts](file:///c:/Projetos/SingViagens/src/lib/logistics/logisticsDb.ts): Persistência Supabase + trilha imutável `logistics_audit_logs` + gerador de proposta multimodal WhatsApp.

---

## 3. Persistência Aditiva no Supabase (Migration v5.0.0)
Aplicada sem alterar nenhuma das 19 tabelas legadas:
- Migration aditiva: [20261209091000_v5_0_0_logistics_intelligence.sql](file:///c:/Projetos/SingViagens/supabase/migrations/20261209091000_v5_0_0_logistics_intelligence.sql)
- Rollback seguro: [rollback_v5_0_0_logistics_intelligence.sql](file:///c:/Projetos/SingViagens/supabase/migrations/rollback_v5_0_0_logistics_intelligence.sql)
- **6 novas tabelas com RLS habilitado**:
  1. `ground_providers`
  2. `ground_vehicle_types` (7 veículos padrão Brasil já semeados)
  3. `logistics_plans` (FKs opcionais `assisted_quote_id`, `group_quote_id`, `order_id`)
  4. `ground_quotes` (versionamento por `revision_number`)
  5. `logistics_scenarios`
  6. `logistics_audit_logs`

---

## 4. Rotas REST & Interface Admin
- `POST /api/logistics/geo` — Geocodificação, aeroportos alternativos no raio e rotas rodoviárias.
- `GET/POST /api/logistics/providers` — Gestão de fornecedores terrestres e catálogo de veículos (RBAC: `gerenciamento`/`operacao`).
- `GET/POST /api/logistics/quotes` — Registro e revisão de cotações terrestres híbridas com auditoria (RBAC: `crm`/`gerenciamento`/`operacao`).
- `GET/POST /api/logistics/plans` — Criação/atualização de planos (`UPSERT_PLAN`), importação do motor aéreo (`FETCH_AIR_OPTIONS`) e fechamento de cenário (`SELECT_SCENARIO` + proposta WhatsApp).
- **UI**: [/admin/logistica](file:///c:/Projetos/SingViagens/src/app/admin/logistica/page.tsx) com atalho direto no header de `/admin` e botão **"Logística Terrestre"** em cada card de `/admin/cotacoes` (`?assistedQuoteId=...`).

---

## 5. Riscos, Pendências Comerciais Externas & Evolução Futura
- **APIs comerciais terrestres**: o módulo opera desde o dia 1 no modo **híbrido (fornecedores cadastrados + cotações manuais versionadas)** e já prevê `api_adapter_key` em `ground_providers` para conectar futuramente APIs comerciais (ex.: ClickBus/Distribusion para ônibus regular, Rentcars/Localiza para locadoras, transfers corporativos) assim que credenciais comerciais forem contratadas.
- **Limites públicos OSM/OSRM**: chamadas a Nominatim e OSRM têm timeout de `4s` e fallback determinístico offline (`CITY_CATALOG_FALLBACK` / `HAVERSINE_ESTIMATED`); em alto volume futuro, recomenda-se contratar instância OSRM própria ou Google Routes API mantendo a mesma interface `geoService.ts`.

---

## 6. Procedimento de Rollback Seguro
Caso seja necessário reverter o módulo sem impactar o portal existente:
1. **Código**: retornar para a branch `main` (`git checkout main`), preservando intactas todas as rotas anteriores (`v4.10.2`).
2. **Banco de dados (opcional, caso deseje remover as 6 tabelas novas)**: executar [rollback_v5_0_0_logistics_intelligence.sql](file:///c:/Projetos/SingViagens/supabase/migrations/rollback_v5_0_0_logistics_intelligence.sql) no SQL Editor do Supabase. Nenhuma tabela existente será afetada.
