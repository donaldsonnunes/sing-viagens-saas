# Guia de Publicação em Produção (Deploy) — Sing Viagens SaaS

> **Arquitetura Recomendada:** **GitHub (Repositório Privado)** + **Railway.app (ou Vercel)** + **Domínio na HostGator (Apontamento DNS)**.

---

## Passo 1 — Subir o Código para o seu GitHub (Já preparado localmente)
O repositório Git local em `c:\Projetos\SingViagens` já está inicializado e com o commit inicial realizado.

1. Acesse [https://github.com/new](https://github.com/new) e faça login na sua conta do GitHub.
2. Em **Repository name**, digite: `sing-viagens-saas`.
3. Marque a opção **Private** (Privado) e clique no botão verde **Create repository** (não marque *Add a README*).
4. Copie a URL do repositório criado (ex.: `https://github.com/SEU_USUARIO/sing-viagens-saas.git`) e rode no terminal:
   ```powershell
   git branch -M main
   git remote add origin https://github.com/SEU_USUARIO/sing-viagens-saas.git
   git push -u origin main
   ```

---

## Passo 2 — Publicar no Railway (Suporta nosso Docker + Banco de Dados) ou na Vercel

### Opção 1A: Publicar na **Railway.app** (Recomendado para Persistência e Docker)
A Railway lê automaticamente nosso `Dockerfile` e mantém os dados salvos (regras do Admin, valor de milheiro e histórico) + banco PostgreSQL no mesmo lugar:
1. Acesse [https://railway.app](https://railway.app) e clique em **Login with GitHub**.
2. Clique em **New Project** → **Deploy from GitHub repo** e selecione `sing-viagens-saas`.
3. A Railway fará o build automático usando nosso `Dockerfile` e colocará o sistema no ar em cerca de 2 minutos.
4. Para adicionar o banco PostgreSQL gerenciado (opcional para a próxima fase): clique em **+ New** → **Database** → **Add PostgreSQL**.
5. No card do serviço `sing-viagens-saas`, vá na aba **Settings** → **Networking (Public Networking)**:
   - Clique em **Generate Domain** para ganhar um link imediato de teste (ex.: `sing-viagens.up.railway.app`).
   - Clique em **+ Custom Domain** e digite o seu domínio da HostGator (ex.: `www.seudominio.com.br`). A Railway mostrará um registro **CNAME** para você colar na HostGator.

### Opção 1B: Publicar na **Vercel** (Criadora do Next.js)
1. Acesse [https://vercel.com](https://vercel.com) e clique em **Continue with GitHub**.
2. Clique em **Add New...** → **Project** e clique em **Import** ao lado de `sing-viagens-saas`.
3. Clique em **Deploy** (não precisa alterar nenhuma configuração, ela detecta Next.js 15 automaticamente).
4. Em 1 minuto seu site estará publicado. Vá em **Settings** → **Domains** e digite o seu domínio da HostGator. A Vercel mostrará exatamente o IP (`76.76.21.21`) e o `CNAME` para colocar na HostGator.

---

## Passo 3 — Apontar o Domínio lá no Painel da HostGator (Mantendo seus E-mails Intactos)
Você **não precisa alterar os Nameservers (NS)** da HostGator se já usa e-mail lá; basta adicionar/editar 2 registros na Zona de DNS:

1. Acesse o **Portal do Cliente HostGator** ([financeiro.hostgator.com.br](https://financeiro.hostgator.com.br)).
2. No menu lateral, clique em **Domínios** e, ao lado do seu domínio, clique em **Alterar DNS / Gerenciar Zona de DNS**.
3. Adicione/Edite apenas estes **2 registros** (isso aponta apenas o site e **não mexe nos seus e-mails MX**):
   - **Se estiver usando Vercel**:
     - **Tipo `A`** | Nome: `@` (ou deixe em branco) | Valor/Destino: `76.76.21.21`
     - **Tipo `CNAME`** | Nome: `www` | Valor/Destino: `cname.vercel-dns.com`
   - **Se estiver usando Railway**:
     - **Tipo `CNAME`** | Nome: `www` | Valor/Destino: *(o endereço `.up.railway.app` que a Railway exibir na tela de Custom Domain)*
4. Salve as alterações. Em cerca de **15 a 30 minutos**, o seu domínio oficial na HostGator já abrirá o sistema da **Sing Viagens e Turismo** com cadeado de segurança **HTTPS (SSL)** ativo!

---

## Passo 4 — Variáveis de Ambiente de Produção (Vercel / Railway)

Configure as variáveis abaixo em **Project Settings → Environment Variables** na Vercel (ambiente `Production`):

### Essenciais (Banco, Sessão & Domínio)
| Variável | Descrição |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Domínio oficial (`https://www.singviagens.com.br`) — usado em links VIP `/acompanhar/trk_...`, onboarding e webhooks |
| `NEXT_PUBLIC_SUPABASE_URL` | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave pública (anon/publishable) do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave `service_role` (somente servidor) para acesso às tabelas protegidas por RLS |
| `SING_AUTH_SECRET` | Segredo forte para assinatura HMAC dos cookies de sessão `HttpOnly` |

### Motores de Voos & Inteligência
| Variável | Descrição |
| --- | --- |
| `APIVIAGENS_TOKEN` | Token oficial da APIVIAGENS |
| `ECONOMILHA_API_KEY` | Chave da API EconoMilha v1 (e MCP de alertas) |
| `ECONOMILHA_HISTORY_API_KEY` | *(Opcional)* Chave dedicada para `/radar` (se omitida, usa `ECONOMILHA_API_KEY`) |

### PIX, Pagamentos & Baixa Automática (Asaas / Mercado Pago)
| Variável | Descrição |
| --- | --- |
| `ASAAS_API_KEY` | *(Recomendado p/ PIX — taxa fixa R$ 2,15)* Chave da API v3 do Asaas (`$aact_prod_...` ou `$aact_hmlg_...` para sandbox) — gera QR Code PIX + baixa automática via `/api/payments/asaas/webhook` |
| `ASAAS_WEBHOOK_TOKEN` | *(Recomendado com Asaas)* Token secreto configurado no Webhook do Asaas (validado no header `asaas-access-token`) |
| `ASAAS_ENV` | *(Opcional)* `sandbox` ou `production` (se omitido, detectado automaticamente pelo prefixo da chave) |
| `SING_PIX_KEY` | Chave PIX padrão da Sing Viagens (fallback BACEN EMV Copia e Cola caso não use gateway) |
| `SING_PIX_BENEFICIARY` | Nome do favorecido (`Sing Viagens e Turismo Ltda`) |
| `MERCADOPAGO_ACCESS_TOKEN` | *(Opcional)* Alternativa para PIX/Cartão via Mercado Pago com webhook em `/api/payments/webhook` |
| `MERCADOPAGO_WEBHOOK_SECRET` | *(Opcional com Mercado Pago)* Valida assinatura HMAC `x-signature` do webhook |

### Alertas da Equipe, Bot LCM & Automações (Ondas 1 e 3)
| Variável | Descrição |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token do Bot do Telegram (importador LCM + alertas instantâneos de nova demanda e PIX pago) |
| `TELEGRAM_WEBHOOK_SECRET` | Segredo enviado no header `x-telegram-bot-api-secret-token` |
| `TELEGRAM_ALLOWED_USER_IDS` | IDs numéricos do Telegram autorizados (separados por vírgula) |
| `TELEGRAM_ALERTS_CHAT_ID` | *(Opcional)* Chat/grupo específico para receber alertas de novas demandas e PIX pagos (se omitido, usa `TELEGRAM_ALLOWED_USER_IDS`) |
| `WHATSAPP_CLOUD_ACCESS_TOKEN` | *(Recomendado — Meta Oficial, \$0/mês)* Token permanente do System User no Meta Business para envio automático de alertas sem risco de bloqueio |
| `WHATSAPP_CLOUD_PHONE_NUMBER_ID` | *(Com Meta Oficial)* Phone Number ID da conta WhatsApp Business no Meta for Developers |
| `WHATSAPP_CLOUD_ALERT_TEMPLATE` | *(Opcional)* Nome do modelo aprovado na Meta para alerta de preço (padrão: `alerta_tarifa_sing`, categoria `Utility`, idioma `pt_BR`) |
| `WHATSAPP_CLOUD_TPL_PAYMENT_OK` / `WHATSAPP_CLOUD_TPL_TICKET_ISSUED` / `WHATSAPP_CLOUD_TPL_CHECKIN` / `WHATSAPP_CLOUD_TPL_POST_TRIP` | *(Opcional — Pós-Venda Meta)* Nomes dos templates `Utility` de pagamento confirmado (`pagamento_confirmado_sing`), bilhete emitido (`bilhete_emitido_sing`), lembrete check-in (`lembrete_checkin_sing`) e pós-viagem NPS (`pos_viagem_nps_sing`) |
| `SING_REFERRAL_COUPON_CODE` | *(Opcional)* Cupom enviado automaticamente na mensagem de pós-viagem (+2 dias) para indicar amigos (padrão: `SINGAMIGO`) |
| `WHATSAPP_CLOUD_VERIFY_TOKEN` | *(Opcional)* Token secreto para validar o webhook `GET /api/webhooks/whatsapp-meta` no painel da Meta |
| `WHATSAPP_WEBHOOK_URL` | *(Alternativa/Fallback)* URL de webhook genérico (n8n / Make / Evolution / Z-API) caso não use a Cloud API oficial da Meta |
| `WHATSAPP_WEBHOOK_TOKEN` | *(Opcional)* Bearer token do webhook genérico de WhatsApp |
| `SING_TEAM_WHATSAPP` / `SING_ADMIN_WHATSAPP` | Telefone WhatsApp da equipe/atendimento (usado em alertas e botão de suporte no `/acompanhar`) |
| `RESEND_API_KEY` | *(Opcional)* Chave Resend para envio automático de e-mails de onboarding e notificações |
| `CRON_SECRET` | *(Opcional)* Segredo `Bearer` para agendar `GET /api/admin/checkin-reminders?cron=1` (lembretes automáticos 48h/24h) |
| `SING_PARTNER_API_KEY` | *(Opcional)* Chave estática adicional da Partner API v1 (além das chaves SHA-256 geradas no `/admin`) |
| `NEXT_PUBLIC_GA4_MEASUREMENT_ID` | *(Opcional — Remarketing/Analytics LGPD)* ID do Google Analytics 4 (ex.: `G-XXXXXXXXXX`), carregado somente após consentimento de Analytics |
| `NEXT_PUBLIC_META_PIXEL_ID` | *(Opcional — Remarketing/Meta Ads LGPD)* ID do Meta Pixel (ex.: `123456789012345`), carregado somente após consentimento de Marketing |

