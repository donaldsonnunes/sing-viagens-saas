# Roteiro de Validação & Operação — Sing Viagens SaaS (v3.8.0 a v4.1.0)

Este documento reúne o **checklist prático de validação em produção** e o guia operacional diário de todas as entregas das **Ondas 1, 2, 3** e do **Módulo de Cotação Assistida via Atendente**.

---

## 1. Onda 1 (`v3.8.0`) — Produtividade no Balcão, Fornecedores & Financeiro Real

### 1.1. Cadastro de Fornecedores / Vendedores de Milhas & Financeiro Real (`/admin`)
- **Acesso**: Perfil `SUPER_ADMIN` ou `GERENTE` (módulo `gerenciamento`).
- **O que validar**:
  - [ ] Visualização dos 4 cards do **Financeiro Real**: **Contas a Receber (Clientes)**, **Recebido (Caixa)**, **Contas a Pagar (Vendedores de Milhas)** e **Lucro Líquido Real Fechado**.
  - [ ] Cadastrar novo vendedor de milhas informando Nome, E-mail, `@telegram`, WhatsApp, Chave PIX, Companhias atendidas e Observações.
  - [ ] Testar edição, ativação/desativação e o link direto `https://t.me/@usuario`.
  - [ ] Na tabela de **Contas a Pagar a Vendedores**, testar **Copiar PIX** e **Marcar Pago** (verificando a baixa imediata do saldo a pagar).

### 1.2. Seleção 1-Clique no CRM, SLA Visual e Auditoria por Operador (`/admin/crm`)
- **Acesso**: Qualquer perfil com módulo `crm` ou `gerenciamento`.
- **O que validar**:
  - [ ] Abrir uma demanda no drawer → **Seção 3**: selecionar um fornecedor no dropdown e confirmar preenchimento automático de **Nome**, **E-mail** e **Chave PIX do Vendedor** + exibição do botão **Chat direto `@usuario`**.
  - [ ] Marcar o checkbox **"Pagamento ao vendedor das milhas já efetuado"** e salvar.
  - [ ] Conferir **SLA Visual** no Kanban (demandas em *Solicitação Pendente* ou *Solicitação em Andamento*):
    - `< 15 min`: badge discreto (`há X min`)
    - `15 a 29 min`: borda e badge **amarelo** (`SLA • X min`)
    - `>= 30 min`: borda e badge **vermelho urgente** (`URGENTE • X min`) + banner de alerta no topo do Kanban.
  - [ ] Conferir **Seção 4 — Auditoria & Histórico por Operador**: validar que cada ação (criação, mudança de status, PNR, vendedor, pagamento) registra nome, e-mail, data/hora e resumo.

### 1.3. Alerta Instantâneo de Nova Demanda
- **O que validar**:
  - [ ] Criar uma nova solicitação no `/checkout` (ou converter uma cotação em `/admin/cotacoes`).
  - [ ] Confirmar chegada automática do alerta no **Telegram Bot** (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_ALERTS_CHAT_ID` ou `TELEGRAM_ALLOWED_USER_IDS`) e/ou **WhatsApp Webhook** (`WHATSAPP_WEBHOOK_URL` + `SING_TEAM_WHATSAPP`).

---

## 2. Módulo de Cotação Assistida via Atendente (`v3.9.0`) — `/admin/cotacoes`

- **Acesso**: Qualquer usuário administrativo (`crm`, `gerenciamento` ou `operacao`), acessível pelos botões **Cotação via Atendente** no `/admin`, `/admin/crm` ou menu superior (`Cotações`).
- **O que validar**:
  - [ ] Selecionar o **Usuário Administrador que originou a cotação** (obrigatório) e o **Canal de Entrada** (`WhatsApp`, `Instagram`, `Telefone`, `Presencial`, `E-mail`, `Indicação`).
  - [ ] Vincular um **cliente já cadastrado** (confirmar preenchimento automático de Nome, WhatsApp, E-mail, CPF e chips da carteira de passageiros frequentes) ou preencher cliente novo + texto/preferências enviadas ao atendente.
  - [ ] Preencher origem, destino, datas, classe e passageiros e clicar em **Realizar Cotação Ao Vivo (APIs Reais)** ou **Cotação Rápida (Cache / 0 Créditos)**.
  - [ ] Selecionar 1-clique o voo de **Ida** e o de **Volta** nos resultados e verificar o preenchimento automático dos horários, milhas, custo, preço referência Cia, **Valor Final Sing**, Economia e Lucro Estimado.
  - [ ] Clicar em **Registrar Cotação** (`COT-...`) e testar **Enviar Proposta no WhatsApp** (validando que a mensagem **não expõe** custo de milhas/margem e vem assinada pelo administrador originador).
  - [ ] Clicar em **Seguir Fluxo → Criar Demanda CRM**, revisar/completar os passageiros no modal, escolher etapa inicial (`1. Solicitação Pendente` ou `2. Em Andamento`) e confirmar geração do protocolo `DEM-...`.
  - [ ] Clicar em **Abrir Demanda DEM-... no CRM** e validar que o drawer já abre automaticamente na demanda recém-convertida (`/admin/crm?demandId=DEM-...`) com a origem registrada na auditoria.
  - [ ] Conferir os KPIs no topo e o filtro/ranking **Por Admin Originador**.

---

## 3. Onda 2 (`v4.0.0`) — PIX Dinâmico com Baixa Automática & Portal VIP sem Login

### 3.1. PIX Dinâmico Mercado Pago / BACEN EMV no CRM (`/admin/crm`)
- **O que validar**:
  - [ ] No drawer de uma demanda (Seção 3), clicar em **Gerar PIX Dinâmico (Mercado Pago)** *(quando `MERCADOPAGO_ACCESS_TOKEN` estiver configurado)* ou **Gerar PIX Copia e Cola (BACEN EMV)** *(gera código oficial CRC-16 válido em qualquer app bancário brasileiro com valor exato)*.
  - [ ] Testar o código **PIX Copia e Cola** gerado no app de um banco (conferir chave, favorecido e valor exato preenchidos).
  - [ ] Clicar em **Gerar WhatsApp (Localizador + PIX) & Mudar p/ Pendente Pagamento** e validar que a mensagem já inclui o **PIX Copia e Cola** e o **Link VIP `/acompanhar/trk_...`**.
  - [ ] *(Com `MERCADOPAGO_ACCESS_TOKEN` configurado)*: confirmar que ao aprovar o PIX, o webhook `/api/payments/webhook` muda a demanda automaticamente para **Pagamento Realizado**, registra na auditoria e notifica a equipe no Telegram/WhatsApp.

### 3.2. Portal Público VIP de Acompanhamento sem Login (`/acompanhar/[token]`)
- **Acesso**: Link direto copiado do drawer do `/admin/crm` (Seção 1 → **Copiar Link** / **Abrir Portal**) ou botão **Acompanhar ao Vivo** no final do `/checkout`.
- **O que validar (em aba anônima / sem login)**:
  - [ ] Abertura direta da viagem sem pedir senha, com **Timeline interativa de 5 etapas** atualizada automaticamente a cada 10 segundos.
  - [ ] Privacidade LGPD: CPFs mascarados (`***.456.789-**`) e zero exibição de milhas, custo, vendedor, chave PIX do vendedor, margem ou observações internas.
  - [ ] Em **Pendente Pagamento**: exibição do QR Code (Mercado Pago), botão 1-clique **Copiar PIX Copia e Cola** e **Copiar Chave PIX**.
  - [ ] Com PNR emitido: destaque grande do **Localizador Oficial (PNR)** copiável em 1 clique e botão **Baixar Bilhete VIP (PNG)**.

---

## 4. Onda 3 (`v4.1.0`) — Check-in 48h/24h, Bilhete PNG Enriquecido & Cartão PNG de Cotação

### 4.1. Fila de Lembretes de Check-in VIP (48h / 24h) (`/admin/crm`)
- **O que validar**:
  - [ ] Para pedidos em **Pagamento Realizado** ou **Pedido Finalizado** com PNR oficial e voo (Ida ou Volta) nas próximas **72h**, conferir a exibição automática da barra **Fila de Check-in VIP** no topo do `/admin/crm`.
  - [ ] Clicar em **Check-in: [Passageiro]** e validar a mensagem no WhatsApp contendo: urgência (`≤ 24h` ou `48h`), Localizador Oficial, horário do voo, bagagem, escalas/conexão, **link oficial de check-in da Cia Aérea** e link do Cartão VIP.
  - [ ] Confirmar que o card muda para **`Enviado ✓`** e grava entrada no `crm_audit_log`.
  - [ ] *(Automação agendada opcional)*: configurar Cron diário/horário chamando `GET https://www.singviagens.com.br/api/admin/checkin-reminders?cron=1` com header `Authorization: Bearer <CRON_SECRET>`.

### 4.2. Bilhete Visual PNG Enriquecido (`TicketShareImageModal`)
- **O que validar**:
  - [ ] No drawer do `/admin/crm` (Seção 3), conferir/editar **Franquia de Bagagem (PNG)**, **Escalas / Conexão Ida** e **Escalas / Conexão Volta** (preenchidos automaticamente quando a compra vem do `/checkout`).
  - [ ] Abrir **Gerar Imagem PNG do Bilhete VIP** e verificar na imagem (`1080px`): Logo Sing Viagens, PNR em destaque, passageiros, horários em laranja negrito, **escalas/conexões** em cada trecho e faixa verde de **Bagagem Inclusa**.
  - [ ] Testar **Copiar Imagem (`Ctrl+V` no WhatsApp Web)**, **Compartilhar (Celular)**, **Baixar PNG** e **Enviar Somente Localizador** como mensagem separada.

### 4.3. Cartão Visual PNG da Proposta de Cotação (`/admin/cotacoes`)
- **O que validar**:
  - [ ] Na aba **Cotações Registradas**, clicar em **Cartão PNG da Proposta**.
  - [ ] Verificar imagem (`1080px`): Logo Sing Viagens, protocolo `COT-...`, nome do cliente, passageiros/classe, Ida e Volta com horários em laranja, **Preço Cia Aérea (riscado)** × **Valor Sing Viagens**, selo verde **"VOCÊ ECONOMIZA R$ X,XX (Y% OFF)"** e assinatura do consultor originador.
  - [ ] Testar **Compartilhar Imagem**, **Copiar Imagem (`Ctrl+V`)**, **Baixar PNG** e **Abrir WhatsApp do Cliente**.

---

## 5. Verificação Técnica de Referência
- **TypeScript**: `npx tsc --noEmit` → 0 erros.
- **Testes unitários**: `npm test` → **25/25 testes aprovados** em `tests/core.test.ts`.
- **Build de produção**: `npm run build` → **59/59 rotas** compiladas sem erros.
