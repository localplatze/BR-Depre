# Produto · Brasileirão da Depressão 2027

## O que estamos construindo

Um app de temporada para uma comunidade pequena que disputa palpites e torneios paralelos do Brasileirão. A experiência deve parecer um jogo de grupo: acompanhar a rodada, competir, torcer, provocar com carinho e guardar a história da turma.

## Pessoas e acesso

- **Jogador:** cria perfil, aguarda aprovação do administrador, acompanha torneios, envia palpites dentro do prazo e personaliza identidade e conquistas.
- **Administrador:** mantém o painel já existente, controlado pelo campo booleano `isAdmin`; pode aprovar participantes, configurar temporada, regras, torneios e pagamentos manuais.
- A inscrição é definida pelo admin em reais antes da temporada. Pagamento via Pix é conferido manualmente. A inscrição pode ser feita até a 5ª rodada; o elenco de participantes é pré-cadastrado. O campeão da Superliga pode receber isenção na temporada seguinte se quiser participar.
- O fluxo obrigatório de perfil pede nome e sobrenome, nome do time, time do coração, escuderia, escudo personalizado, avatar e confirmação final. Durante o desenvolvimento, `REQUIRE_PROFILE_SETUP_EVERY_LAUNCH` mantém o fluxo ativo em toda abertura do app; para o lançamento, esse sinalizador volta a exigir a configuração apenas de quem ainda não concluiu o perfil.

## Temporada e competições

As regras vigentes estão detalhadas em [`../PLANO-APP-TEMPORADA-2027.md`](../PLANO-APP-TEMPORADA-2027.md). Esse documento é a fonte de decisões para Superliga, Liga do Top 8 e X-Salada (ambas em pontos corridos), Supercopa, Libertadores, Recopa, Resta Um, Cinturão do Mês, Formula Depre, palpites e artilheiro.

## Produto técnico

- As abas Recopa e Resta Um configuram a temporada 2027 em `tournaments/recopa/2027` e `tournaments/restaUm/2027`, com backup por alteração. A Recopa permite ao administrador selecionar manualmente dois competidores, atualizar o status e registrar o placar; os jogadores consultam o confronto pela tela própria e o troféu é cadastrado manualmente na galeria. O Resta Um permite início manual, seleção de participantes aptos, apuração do menor resultado em rodada encerrada com desempate pela posição da Superliga, cortes excepcionais ou manuais justificados, reintegração e histórico da edição. A Home prioriza os registros de 2027 e mantém fallback para o caminho legado.
- A Libertadores 2027 permite configurar participantes e etapas com nomes/formato/status, vincular cada duelo à rodada global, calcular pontos de forma dinâmica com a rodada ativa, confirmar os classificados por fase e disponibilizá-los para a etapa seguinte. A tela pública mostra o status do jogador e o histórico navegável das fases; a quantidade e os nomes das etapas permanecem definidos pelo administrador, conforme o acordo da edição.
- A Libertadores 2027 fica em `tournaments/libertadores/2027`: critério de vagas baseado na Superliga anterior, confirmação de acordo, classificação e participantes inscritos; fases e formatos são configurados pelo admin. Cada confronto pode ser vinculado às rodadas do calendário global; sua pontuação é calculada ao vivo e consolidada ao encerrar essas rodadas. O admin confirma os classificados antes de liberar a fase seguinte e revisa os confrontos. A gravação sincroniza as rodadas usadas com o calendário 2027 e cria backup dos dados anteriores.
- O Cinturão 2027 usa `tournaments/cinturao/2027` para detentor, desafiante, placar mensal e histórico; o ranking mensal soma, por jogador apto, os pontos das rodadas globais marcadas para o Cinturão e apresenta a contribuição rodada a rodada. A Home mostra o pódio atual e os três meses anteriores; `/cinturao` apresenta disputa, ranking mensal e histórico. Resultados de duelos podem ser importados da Supercopa quando ligados a rodadas marcadas para o Cinturão. A Fórmula Deprê 2027 fica em `tournaments/formulaDepre/2027`: catálogo de escuderias ajustável antes da largada, até dois pilotos por equipe, classificação individual e de construtores calculada ao encerrar cada rodada marcada, usando a pontuação de palpites compartilhada e os pontos F1 25–18–15–12–10–8–6–4–2–1. Cada fechamento grava resultados por rodada, classificação, construtores e backup. `/formula-depre` apresenta a classificação e os resultados por rodada; escuderias e pilotos ficam bloqueados após o início.

- A Superliga permite abrir a ficha de cada jogador a partir das tabelas. A ficha exibe avatar, escudo, nome do time, nome do jogador e desempenho nas últimas rodadas concluídas da fase selecionada.
- Expo / React Native em JavaScript, com Android, iOS e web como alvos.
- Firebase Auth por e-mail e Google. A conta deve permitir vincular os dois métodos sem criar identidades duplicadas.
- Realtime Database existente no plano Spark, compartilhado com o site nesta primeira versão. Manter leituras em caminhos específicos e resumos pequenos; não escutar a raiz nem baixar coleções inteiras.
- O banco guarda metadados e referências a arquivos do Dropbox; nunca imagens em Base64 nem bytes de imagem.
- ESPN continua como fonte de eventos de gol e assistência, com revisão/correção manual administrativa quando necessário.
- Horários e fechamento seguem os prazos individuais atuais e fuso Manaus. Toda rodada dá pelo menos 18 horas para palpitar.

## Princípios do produto

1. Regras e prazos ficam visíveis antes da confirmação do palpite.
2. Palpites de outras pessoas permanecem ocultos até o início da rodada.
3. O app não inventa números, status de pagamento, notícias ou estatísticas.
4. Estados sem dados explicam o que falta e quem pode resolver.
5. Perfil e conquistas celebram a turma sem expor dados pessoais desnecessários.

## Estado atual

O painel também inclui premiações e conquistas (`seasons/2027/awards`), com divisão de receita, ajustes, registros com critério e trilha de auditoria; pagamento de inscrição pode ficar pago, pendente ou isento. Conteúdo e Notificações gerencia resenhas revisadas (`seasons/2027/feed`) e avisos in-app (`seasons/2027/notifications`), respeitando preferências individuais. Os jogadores consultam suas conquistas, resenhas e caixa de notificações nas telas ligadas à Home. Notificações push ainda exigem um emissor confiável no servidor.

O login por e-mail está conectado ao projeto Firebase já usado pelo site e mantém a sessão no aparelho. A Home e a tela de palpites consultam `seasons/2027/rounds` para a rodada ativa; resumos pessoais seguem em `appHome/users/{uid}`. O status da temporada 2027 (`a_iniciar`, `em_andamento`, `concluida`) é definido no painel e mostrado na Home e Superliga. A Superliga usa apenas membros aptos registrados em `seasons/2027/members/{uid}`. Administradores com `users/{uid}/isAdmin === true` veem o acesso ao painel, que protege a rota. A aba Jogadores mostra escudos, aptidão e pagamento; aptidão e pagamento são gravados separadamente, com autor e horário. A Superliga é atribuída automaticamente a quem está apto. A gestão da Superliga define o corte do Brasileirão, acompanha a rodada atual, associa rodadas do bolão à fase geral ou às fases finais simultâneas, configura bônus e participantes do Top 8, participantes do X-Salada, que é uma liga de pontos corridos e o pódio, com trilha administrativa. A aba Supercopa salva a edição 2027 em `tournaments/supercopa/2027`: participantes aptos inscritos na competição, composição e sorteio auditável dos grupos, calendário todos-contra-todos ligado às rodadas 2027, classificação, potes, Séries A/B/C e mata-mata de ida e volta. Cada gravação da edição cria backup da configuração anterior. A aba Rodadas cria, edita e exclui calendários em `seasons/2027/rounds`, com backup antes de mudanças destrutivas, importação ESPN e critérios revisáveis de seleção. Cada partida importada salva nome, escudo e identificador de clube/partida da ESPN; a tela de palpites prioriza esses dados registrados. Resultados oficiais consideram somente o tempo regulamentar, sem prorrogação ou disputa de pênaltis. As demais configurações do painel continuam em construção. A tela de cadastro ainda é apenas visual. O acesso Google foi deixado de fora por enquanto.
