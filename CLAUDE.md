# Carlog

**Carlog** ("o histórico do seu carro") é um app pessoal para registrar e acompanhar todas as despesas do carro (combustível, manutenção, melhorias etc.), ver quanto já foi gasto e planejar gastos futuros. O nome e o descritivo ficam em `src/config.ts` (`APP_NAME`, `APP_TAGLINE`); o repositório se chama `carlog` e a pasta local ainda `histórico-carro`. Endereço de produção: https://usecarlog.vercel.app.

Idioma: interface, textos e mensagens em **português (pt-BR)**. Valores em **R$** (BRL), datas no formato `dd/mm/aaaa`. Código (nomes de variáveis, funções, tipos) em inglês.

## Stack (padrão, pode ser trocada)

- Uso em **celular e computador**: o app é um **PWA** (instalável na tela inicial do celular) com layout responsivo.
- Persistência e sincronização: **Supabase** (Postgres + login por e-mail, plano gratuito atende). Os dados ficam na nuvem e aparecem igual nos dois dispositivos. Login simples (e-mail + link mágico ou senha) só para proteger os dados, uso individual. Regras de acesso (RLS) garantem que cada usuário só vê os próprios dados. Chaves estrangeiras compostas `(user_id, id)` (gasto/planejado → categoria, planejado → gasto) impedem referenciar linhas de outro usuário, o que o RLS sozinho não cobre (a checagem de uma FK simples ignora o RLS). Senha mínima de 8 caracteres também no servidor (painel do Supabase: Authentication → Sign In / Providers → Email → Minimum password length), além da checagem do app em `lib/password.ts`. Ao trocar a senha, o app encerra as outras sessões (`signOut({ scope: 'others' })`); o painel também deve ter "Secure password change" ligado (Authentication → Sign In / Providers → Email), que exige login recente para trocar a senha (o app mostra "entre de novo" se o servidor pedir). A tela de nova senha só abre com o evento `PASSWORD_RECOVERY` da biblioteca (ouvido em `supabase.ts`), não por um `type=recovery` solto na URL. O login não confere tamanho de senha no cliente (quem decide é o servidor). Verificação em duas etapas (MFA) decidida como fora do escopo: o cadastro é fechado e o uso é individual.
- **Vários veículos (issue #9, fase final):** o banco tem `cars` e `car_id` em gastos e planejados. Duas migrações: `2026-11-26_veiculos-expandir.sql` (criou `cars` e `car_id`, com um gatilho que preenchia o carro para o app antigo não quebrar) e `2026-11-28_veiculos-contrair.sql` (`car_id` obrigatório e gatilho `fill_car_id` removido: gasto sem carro é recusado; rodar só com o app novo no ar e recarregado nos aparelhos). O app usa carros (fases 2 e 3): `Car`/`carId` em `types.ts`, `cars` em `AppData`, CRUD em `storage/remote.ts`, regras puras em `lib/cars.ts`. `useData(userId)` guarda o carro ativo no `localStorage` do aparelho (uma chave por usuário) e entrega `data` já FILTRADO pelo carro ativo (gastos e planejados; categorias e lista de carros são da conta toda) e `allData` com tudo (backup, contagens por conta). Telas: seletor de carro no topo (só com 2+ carros, `CarSwitcher`) e Ajustes → Carros (`CarsSection`: criar, editar, remover). Gravações de carro entram numa fila em `useData` (gasto num carro novo espera o carro chegar ao banco). O backup aceita `cars` e `carId` opcionais, casando carros pelo nome na importação; o que vem sem carro cai no carro ativo. Mover lançamento entre carros: ao editar um gasto ou planejado (com 2+ carros) o formulário mostra "Carro" (`CarField`); o par ligado (planejado "realizado" ↔ gasto que ele gerou) vai junto, e, se o gasto é de uma série de gasto recorrente (seção 8), a série inteira. Quem grava é a função do banco `move_to_car` (atômica, só muda o `car_id`; migração `2026-12-06_mover-para-carro.sql`, rodar ANTES do app novo ir ao ar); a edição comum NÃO grava `car_id` (`remote.updateExpense`/`updatePlanned`), para não desfazer uma mudança de carro. `linkedToMove` em `lib/cars.ts` só serve para o estado local (otimista). Importar: Ajustes → Backup tem "Itens sem carro entram em" (vale para backup sem carro e para os dados antigos do navegador; carros do backup casam pelo nome). Categorias são da conta (valem para todos os carros); carro com dados não pode ser apagado (FK `no action`) e o último carro também não (gatilho `keep_last_car`, com trava).
- **Tabela FIPE:** o carro pode ser vinculado à FIPE (Ajustes → Carros → "Vincular à FIPE": marca → modelo → ano, `components/FipePicker.tsx`). Cliente em `lib/fipe.ts`, direto do navegador para `fipe.parallelum.com.br` (API pública de terceiro, sem chave, CORS aberto, ~500 consultas/dia por IP, pode mudar ou sair do ar: se falhar, só o card some, o app segue). O host está no `connect-src` da CSP. O carro guarda os códigos, o nome e o valor na hora de vincular (`Car.fipe`, colunas `fipe_*` em `cars`, migração `2026-11-30_carro-fipe.sql`: tudo ou nada); a Visão geral mostra o valor atual (`FipeCard`, cache em memória de 30 min) e a variação desde o vínculo, mais a lista dos últimos 3 meses (o plano gratuito da API só entrega o mês atual e mais dois; antes disso exige assinatura, e o campo de histórico vem vazio). Os meses passados ficam no `localStorage` do aparelho (`carlog:fipe:…`, não mudam). Gráfico de 12 meses ficou de fora de propósito: dependeria de gravar o valor todo mês no banco ou de token pago. Os códigos entram no caminho da URL, por isso são validados (`isFipeCode`) no backup e no banco. Nenhum dado da conta vai para a FIPE.
- Acesso aos dados isolado em uma camada (`src/storage/`) para poder trocar o provedor (ex.: Firebase) sem mexer nas telas.
- Sem cache local por enquanto: o app carrega tudo do Supabase ao abrir (precisa de internet). Modo offline completo decidido como fora do escopo (#7 fechada): uso individual, o lançamento costuma ser feito em casa com internet, e o custo (cache, fila de gravações, conflito entre aparelhos) não compensa. O risco que importa é perder o gasto digitado se o envio falhar com sinal ruim: resolvido sem offline (#76): criar e editar gasto/planejado (e "marcar como realizado") só alteram a tela depois de o servidor confirmar (`useData` devolve a Promise) e o formulário fica aberto com o que foi digitado se falhar. O id do lançamento nasce no formulário e é o mesmo a cada tentativa, então reenviar depois de uma resposta perdida não duplica (`insertOnce` trata "chave duplicada" como sucesso; `complete_planned` já era repetível). Apagar e as demais telas continuam otimistas.
- Esquema do banco, regras de acesso (RLS), categorias padrão e bucket de fotos: `supabase/schema.sql` (rodar uma vez no SQL Editor). Mudanças depois disso vão em `supabase/migrations/AAAA-MM-DD_nome.sql` (o usuário roda no SQL Editor) e também são refletidas no `schema.sql`, para instalações novas.
- Cabeçalhos de segurança e CSP ficam em `vercel.json`. `img-src` e `connect-src` aceitam só o host exato do projeto Supabase (`<ref>.supabase.co`, o mesmo de `VITE_SUPABASE_URL`): trocar de projeto exige trocar o host no `vercel.json`. `index.html`, `sw.js` e `registerSW.js` saem com `Cache-Control: no-cache`. Qualquer origem nova (fonte, imagem, API externa, script) precisa entrar na CSP, senão o navegador bloqueia (a CSP está valendo; para testar uma mudança sem bloquear, usar `Content-Security-Policy-Report-Only` e olhar o console).
- Automação: CI no GitHub Actions (lint, testes, build) e Dependabot semanal; ver `.github/`. A `main` tem proteção de branch (configuração do GitHub, não está no código): o merge exige a checagem `check` do CI verde, vale também para o dono e bloqueia push direto e force push; não exige aprovação de revisão (dono único: o autor não aprova o próprio PR, então NÃO ligar revisão obrigatória nem de code owners). Se precisar furar a regra numa emergência: Settings → Branches → editar a regra → desmarcar "Do not allow bypassing".
- Fotos: Supabase Storage, bucket privado `receipts`, caminho `<user_id>/<image_id>.jpg`. O id da foto é conferido como UUID (`lib/imageId.ts`) antes de montar o caminho; o cache de fotos baixadas é limpo no `SIGNED_OUT`; foto enviada cujo gasto o banco recusa (erro com `code`, não falha de rede) é apagada (`cleanupOnError`; em dúvida, não apaga), e foto tirada de um gasto só é apagada depois de o banco confirmar (`thenCleanup`). A galeria tem limite de 60 só no app (a listagem tem folga até 100). A migração/importação apaga do Storage as fotos que já subiram se o servidor recusar os gastos.
- **Apagar um usuário** (Authentication → Users): as linhas do banco somem em cascata mas os arquivos do bucket NÃO: antes de apagar, abrir Storage → `receipts`, entrar na pasta com o id do usuário e apagar a pasta inteira (fotos dos gastos e `gallery/`). Não apagar por SQL em `storage.objects` (some o registro e o arquivo continua no armazenamento). Decidido manual de propósito: cadastro fechado, uso individual, não vale uma rotina automática.
- Testes: Vitest (focar em cálculos de totais/filtros)
- **Tema do interior (redesign):** (telas prontas: Visão geral, Gastos, Planejados, Ajustes, Galeria) o app logado tem dois temas, Claro "Areia" e Escuro "Marinho", com escolha Sistema/Claro/Escuro em Ajustes → Aparência (guardada neste aparelho; `lib/theme.ts`, `useTheme.ts`). `useTheme` põe a classe `light` ou `dark` no `<html>` e `app-shell` no `<body>` só enquanto o app está aberto; a landing e o login NÃO ganham classe e seguem só o sistema. As cores do interior são tokens semânticos (`bg-surface`, `border-line`, `text-ink`, `text-ink-soft`, `bg-track`, `bg-wash`, `text-wash-ink`, `text-link`, `divide-rule`…), definidos em `@theme` no `index.css` (valores "clássicos" para landing/login, com versão escura pelo sistema) e sobrescritos em `:root.light` e `:root.dark`. No interior use os tokens, não `bg-white`/`slate-*`; para algo que só muda no escuro use a variante `night:` (vale com a classe `dark`), e NÃO `dark:` (essa segue o sistema e é da landing/login). Cada categoria tem cor fixa pelo nome (`lib/categoryColor.ts`, classes `cat-0…5`). O desenho está no Figma (Marca → Sections "Interior do app") e numa página HTML de decisão de tons.
- **Navegação:** no computador (a partir de `md`) o menu é lateral e fino, só com ícones (`components/SideNav.tsx`, ícones em `NavIcons.tsx`); abre POR CIMA do conteúdo ao passar o mouse ou focar com o teclado, e o alfinete fixa aberto (escolha guardada neste aparelho, `lib/menu.ts`, o conteúdo ganha margem). Rodapé do menu: carro em uso, botão rápido de tema claro/escuro e o alfinete. Itens: Visão geral, Gastos, Planejados, Fotos (a Galeria), Ajustes. No celular continua o topo com logo e carro e a barra de abas embaixo (mesmos 5 itens). A Galeria não filtra por carro, então o seletor de carro some nela.
- Marca: logo "velocímetro" desenhado em código (`src/lib/gauge.ts` + `src/components/Logo.tsx`, versão grossa para tamanhos pequenos e fina para fundos grandes). Ícones do PWA/favicon saem de `design/build-icons.mjs` (ver o cabeçalho do script). Fonte de destaque Space Grotesk 700, hospedada em `public/fonts/` (SIL OFL), usada nos títulos da landing e do login.
- Design no Figma (arquivo do Carlog, "landing e login"): landing e login desenhados lá antes de implementar. A imagem de prévia do link (`public/og-image.png`) sai de `design/build-og-image.mjs`.

## Funcionalidades

### 1. Cadastro de gastos (cards)
Formulário para adicionar um novo gasto, exibido como card. Campos:
- **Descrição** (obrigatório)
- **Valor** (obrigatório, R$)
- **Data** (obrigatório, padrão hoje)
- **Categoria** (obrigatório, ver abaixo)
- **Tipo**: `manutenção` | `valorização` | `rotina` (ver abaixo)
- **Quilometragem** (opcional): útil para registrar em que km foi feita a troca de óleo, o polimento etc.
- **Observações** (opcional)
- **Fotos** (opcional, até 5): nota fiscal da oficina, peça etc. Reduzidas no cliente (máx. 1600px, JPEG) antes de salvar. Ficam no Supabase Storage (`src/storage/images.ts`); o gasto guarda só os ids em `attachments`. As fotos não entram no backup JSON.

Cards podem ser editados e excluídos (com confirmação).

### 2. Categorias
Padrão: Combustível (posto), Manutenção, Peças, Seguro, IPVA/Licenciamento, Estacionamento/Pedágio, Lavagem/Estética, Multas, Acessórios, Outros.
O usuário pode criar, renomear e remover categorias próprias.

### 3. Tipo do gasto
Separa a natureza do gasto, independente da categoria:
- **Manutenção**: mantém o carro funcionando (troca de óleo, pneus, freios).
- **Valorização**: não é manutenção, mas agrega valor ou conforto (polimento, LED, som, película).
- **Rotina**: custo de uso (combustível, estacionamento, pedágio, seguro, IPVA).

### 4. Aba "Gastos" (total gasto)
- Lista de todos os gastos realizados, mais recentes primeiro
- Filtros: categoria (múltipla), tipo, período (data inicial/final)
- Total gasto reflete os filtros aplicados
- A lista é agrupada por mês, com subtotal (`groupByMonth` em `lib/calc.ts`); cada gasto mostra data, categoria colorida (cor fixa pelo nome) e km acima do nome. Os filtros ficam recolhidos num botão no celular e sempre à vista no computador. O botão "+ Novo gasto" fica no topo no computador e flutuante no celular. No formulário o valor vem primeiro e em destaque.

### 5. Aba "Visão geral" (dashboard)
- Total gasto no geral, no mês atual e no ano atual
- Gasto por categoria (gráfico de pizza ou barras)
- Gasto por tipo (manutenção x valorização x rotina)
- Evolução mensal (gráfico de barras ou linha)
- Últimos gastos
- Total planejado pendente (vindo da aba Planejados)
- Se houver quilometragem: custo por km
- Card "Valor do carro" (tabela FIPE) quando o carro está vinculado, com a variação desde o vínculo
- Cartão "Próximas manutenções" (gastos recorrentes, ver seção 8): o que vence primeiro, com "Registrar de novo"

### 6. Aba "Planejados"
Gastos que ainda não aconteceram. Ex.: "trocar farol para LED, média R$ 400".
Campos: descrição, categoria, tipo, **valor estimado** (ou faixa mín–máx), prioridade (baixa/média/alta), observações/link de referência, status (`planejado` | `realizado`).
- Total estimado dos itens planejados
- Visual como Gastos: total estimado no sky-card, itens numa lista com categoria colorida, prioridade e tipo à direita; "+ Planejar gasto" no topo (computador) ou flutuante (celular); no formulário o valor estimado vem em destaque.
- Ação **"Marcar como realizado"**: converte o item em um gasto real, pré-preenchendo o formulário (o usuário informa o valor real e a data)

### 7. Relatório para venda (Ajustes → Relatório para venda, issue #84)
PDF do histórico do carro em uso para mostrar a um comprador (`components/SaleReport.tsx`, regras puras em `lib/report.ts`). Duas etapas em tela cheia: o dono ESCOLHE o que entra (chips por tipo: manutenção e valorização já vêm marcadas, rotina não; lançamento a lançamento; opções de mostrar valores e observações; fotos das notas UMA A UMA, nenhuma marcada, porque nota pode ter CPF, placa ou endereço) e depois vê o documento, que sai pelo "Salvar como PDF" do navegador (`window.print()`). Decidido: sem link público e sem dependência de PDF (nenhuma regra nova no Supabase, nada sai do aparelho). O documento é SEMPRE claro (cores fixas, não os tokens do tema), com resumo (período, lançamentos, km mais recente, total), lançamentos do mais antigo ao mais novo e aviso de que os dados são informados pelo dono e não verificados. O estilo de impressão (`@media print` no `index.css`) esconde o app (`body.printing-report > :not(.report-root)`). Carrega só ao abrir (lazy em Ajustes). Fora do escopo: link de leitura com validade, todos os carros de uma vez, valor da FIPE no documento.

### 8. Gasto recorrente e próximas manutenções (issue #83)
Um gasto pode pertencer a uma **série** ("troca de óleo a cada 10.000 km e/ou 12 meses"): tabela `services` (`Service` em `types.ts`: `carId`, `name`, `everyKm?`, `everyMonths?`, pelo menos um dos dois) e `expenses.service_id` opcional (migração `2026-12-07_gasto-recorrente.sql`, só adiciona, rodar ANTES do app novo ir ao ar). Regras puras em `lib/services.ts` (com testes): o próximo vencimento sai do ÚLTIMO gasto da série, pelo km real (se trocou aos 164,2 mil, o próximo é aos 174,2 mil) e/ou pela data (`addMonthsToDate`, 31/jan + 1 mês = 28/fev), e vale o que vier primeiro. Status: atrasado (passou), chegando (faltam ≤10% do intervalo em km ou ≤30 dias) e em dia; série por km sem km no último gasto fica "Sem km" (só o prazo vale se há meses). O km atual do carro é o do gasto mais recente que tem km (`currentOdometer`, mostrado no cartão com a data). **Previsto × feito** (`seriesDeltas`/`describeDelta`): para cada gasto da série menos o primeiro, "adiantado 800 km", "atrasado 3 semanas" ou "no km previsto"/"no prazo" (folga de 1% do intervalo e 3 dias); aparece na linha "↻ Série …" do `ExpenseCard`. Telas: bloco "Repete?" no `ExpenseForm` (`SeriesField`: não, série nova, ou entrar numa existente, com o intervalo editável; vale para a série toda; some se o carro está sendo mudado) e cartão "Próximas manutenções" na Visão geral (`UpcomingCard`, mais urgente primeiro) com "Registrar de novo", que abre o formulário com os dados do último gasto já ligado à série. O formulário de "marcar como realizado" (Planejados) não tem série. A série é por carro; **mover um gasto de série entre carros move a série inteira** (todos os gastos, planejados ligados e a própria série), pela função `move_to_car`; `linkedToMove` devolve `serviceIds` para o estado local. Série sem gasto some das telas (apagar gastos não apaga a linha da série; apagar a série solta os gastos, `set null`); apagar um carro vazio leva as séries vazias dele (`cascade`). Gravação: `ExpenseInput.service` cria/atualiza a série e `serviceId` só liga a uma existente; `useData` grava a série antes do gasto (a chave estrangeira exige; `saveService`: série nova repetível com o mesmo id; série existente só muda nome e intervalos, NUNCA o carro, para um aparelho desatualizado não desfazer uma mudança de carro). O backup leva `services` (opcional, validado em `lib/backup.ts`) e `serviceId` nos gastos; na importação as séries ganham id novo, no carro do primeiro gasto dela; gasto cuja série não veio, ou que cai noutro carro que não o da série, entra sem série. A exportação não leva séries vazias. Gravar série e gasto são duas chamadas (sem rollback): se o gasto falha, a série nova fica vazia e escondida. "Registrar de novo" sugere o km atual do carro no campo de km. Fora do escopo: notificação (o aviso é só dentro do app) e série em planejado.

### 9. Landing e login (antes de entrar)
Quem não tem sessão vê a **landing** (`src/pages/Landing.tsx`) e, ao clicar em "Entrar", o **login** (`src/pages/Login.tsx`). Os detalhes (as 5 seções, animações, mapa da página, pedir acesso, carregamento por pedaços e o login) estão na skill `landing` (`.claude/skills/landing/SKILL.md`), que carrega quando você mexe nesses arquivos.

## Modelo de dados

Os tipos (`Expense`, `PlannedExpense`, `Car`, `Service`, `Category`, `AppData`) estão em `src/types.ts`. Valores em reais com 2 casas (somar em centavos), datas em ISO `yyyy-mm-dd`, `carId` obrigatório em gastos e planejados, e `PlannedExpense.expenseId` liga o planejado ao gasto criado ao "marcar como realizado".

## Convenções

- Botões: definidos uma vez em `src/index.css` (`btn`, `btn-primary`, `btn-outline`, `btn-ghost`, `btn-danger` e o branco `btn-light`, com tamanhos `btn-lg` e `btn-xl`); telas combinam essas classes em vez de repetir `!bg-… !px-…` na mão. Variações pontuais (`px-5`, borda) entram como utilitários normais, sem `!`, porque o CSS gerado põe os utilitários do Tailwind depois dos botões.
- Cálculos de totais e agrupamentos ficam em funções puras em `src/lib/`, com testes. Componentes só exibem.
- Formatação de moeda e data centralizada em um único helper (`Intl.NumberFormat` / `Intl.DateTimeFormat` com `pt-BR`).
- Trabalhar valores monetários com cuidado de arredondamento (somar em centavos ou arredondar na exibição).
- Layout responsivo, pensado primeiro para celular (o uso típico é registrar o gasto logo após pagar).
- Não adicionar dependências sem necessidade; manter o projeto simples (por isso fonte hospedada em `public/`, animações em CSS/IntersectionObserver e logo desenhado em código).
- Limites de tamanho (descrição 200, observações 2000, nome de categoria 100, 5 fotos por gasto) ficam em `src/lib/limits.ts` e são repetidos no banco (`check` em `schema.sql`; migração com `not valid`, que só vale para gravações novas). A importação de backup passa por `lib/backup.ts` (`validateBackup`: formato, tipos, tamanhos, mensagem em pt-BR com o número da linha) antes de qualquer envio.
- Avisos de erro e sucesso usam `Notice` (`components/Notice.tsx`, arquivo próprio e leve porque entra no pacote principal: `alert` para erro, `status` para sucesso; `action` mostra um botão como "Fechar" ou "Recarregar"; ao aparecer, o aviso rola até ficar à vista e o de erro treme, sem movimento com `prefers-reduced-motion`; para repetir o efeito com o mesmo texto, trocar a `key`, o que `useFormError` faz nos formulários). Nas telas logadas o padrão (`scheme="app"`, usa `night:`); na landing e no login, `scheme="system"` (usa `dark:`). Não montar caixa vermelha/verde na mão. Janelas (`Modal`) têm título, corpo que rola e `footer` fixo FORA da rolagem (botões Cancelar/Salvar vão na prop `footer`, com `form=` apontando para o formulário): não usar barra `sticky` dentro do corpo, ela cobre o fim do conteúdo e dos erros.
- Toda animação respeita `prefers-reduced-motion` (sem movimento próprio nesse caso).
- Dados do usuário nunca são apagados sem confirmação. Incluir exportar/importar JSON como backup, mesmo com os dados na nuvem.
- Chaves e URL do Supabase ficam em variáveis de ambiente (`.env.local`, fora do git). Só a chave pública (anon) vai para o front-end; nunca a `service_role`.

## Comandos

Node instalado via Homebrew; se `node`/`npm` não forem encontrados no shell, usar `export PATH="/opt/homebrew/bin:$PATH"`. Os scripts (`dev`, `build`, `test`, `lint`) estão no `package.json`; `npm run build` também checa os tipos e gera o PWA.

## Fora do escopo (por enquanto)

Contas para outros usuários, modo offline completo (decidido não fazer, ver Stack), controle de consumo (km/l), notificações (push) de manutenção (o aviso dentro do app já existe, seção 8), OCR de notas fiscais. Podem virar fases futuras; o modelo de dados deve facilitar adicionar `carId` depois.

## Perguntas em aberto

- ~~Um carro só ou vários?~~ Decidido: vários veículos (issue #9; ver Stack).
- ~~Sincronização?~~ Decidido: celular + computador, via Supabase e PWA.
- ~~Km?~~ Decidido: campo opcional de quilometragem em qualquer gasto. Controle de consumo (km/l) fica fora por ora.
- ~~Provedor?~~ Decidido: Supabase. O usuário vai criar a conta e o projeto (gratuito); o app só é ligado aos dados depois, com a URL e a chave `anon` em `.env.local`.
