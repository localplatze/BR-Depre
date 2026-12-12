# ADMBall · checklist de evolução

**Escopo:** evoluir o ADMBall como beta dentro do site, preservando o futebol online atual. Este documento organiza a ordem futura de trabalho; não altera o banco nem as partidas.

## Decisões do produto

- **Jogar sozinho:** partida livre contra/com jogadores controlados pelo jogo. Não grava partida, estatística, rating, troféu nem histórico no banco.
- **Jogar online:** oferece dois caminhos: partida rápida (pareamento) ou encontrar salas existentes.
- **Criar sala:** configura acesso, formato e regras; depois abre o lobby, onde o anfitrião pode editar enquanto aguarda.
- **Salas e descoberta:** Firebase Realtime Database (RTDB) guarda metadados e estados necessários para encontrar/organizar salas; WebRTC transporta estado e ações em tempo real depois que os jogadores entram.
- **Ranking:** somente partidas concluídas entre pessoas, sem nenhum espaço preenchido por IA. Treino/solo nunca entra.
- **Configurações de controle:** são preferências de cada jogador, não regras compartilhadas da sala. Persistir na conta e manter cache local.

## Modos e regras

| Formato | Duração | Regra proposta |
|---|---:|---|
| Normal | 2, 3 ou 5 min | Encerra no tempo; empate permitido ou prorrogação configurada para a sala. |
| Gol de ouro | Tempo máximo configurável | Primeiro gol encerra; precisa de limite máximo para não ficar sem fim. |
| Até 3 gols | Sem relógio visível | Primeiro a 3 vence; adicionar limite de segurança interno/externo contra partidas intermináveis. |
| Chuva de gols | Curta, por exemplo 90 s | Campo pequeno, foco em partidas rápidas e casuais. |
| Rei da quadra | Sessão contínua | Vencedor permanece e desafiante seguinte entra; tratar como fila/sessão, não como partida tradicional. |

No modo solo, o tamanho 1×1, 2×2, 3×3 ou 4×4 define quantos jogadores controlados pelo jogo completam ambos os times. A dificuldade altera a força relativa dos companheiros e adversários: **Fácil** favorece o time do usuário; **Médio** equilibra os lados; **Difícil** dá vantagem aos adversários.

Campo do jogo deve poder variar por **textura de gramado** e **dia/noite**, sem alterar física ou vantagem. A bola clássica deve voltar a ser preto e branco; as outras bolas ficam como opções cosméticas numa faixa horizontal.

O sorteio/cara ou coroa acontece ao abrir a partida. Antes do primeiro movimento, mostrar o resultado claramente: moeda, quem ganhou, quem escolheu lado/campo e quem dá a saída. No solo, a escolha pode ser automática pela IA, sempre apresentada ao jogador.

## Checklist por ordem de implementação

### 0. Fechar regras e contrato de dados

- [x] Definir duração, encerramento e elegibilidade para ranking.
- [x] Definir estados e transições da partida.
- [x] Definir configuração versionada, participantes e preferências pessoais.

O módulo [match-contract.js](./match-contract.js) declara a configuração v1. Este contrato fica disponível para os próximos passos. As salas existentes ainda usam seus campos atuais, incluindo `mode: football` para identificar o jogo, `duration` e `teamSize`. Na integração, `config.format` identifica a regra de futebol e a ausência de `config` preserva o comportamento legado.

#### Encerramento e série

- **Normal:** 2, 3 ou 5 minutos. Empate leva a 60 segundos de gol de ouro. Sem gol, termina empatado.
- **Gol de ouro direto:** encerra no primeiro gol. Limite selecionável de 2, 3 ou 5 minutos. Sem gol, termina empatado.
- **Até 3 gols:** encerra ao chegar a três. Limite interno de cinco minutos, sem seletor de duração. No limite, vale o placar.
- **Chuva de gols:** 90 segundos, campo curto e placar final pelo tempo. Sem seletor de duração. Usar 1×1 ou 2×2 por padrão na futura interface.
- **Rei da quadra:** casual. A fila mantém o vencedor para o próximo duelo. A regra de cada duelo é independente da fila.
- **Melhor de três:** vence quem chegar a duas vitórias. Empate consome um jogo, sem dar vitória a nenhum lado. Após três jogos, prevalece o número de vitórias e, se igual, a série termina empatada. Uma série vale uma sessão para classificação.
- **Cara ou coroa:** registrar em memória o lado vencedor, a escolha de campo/lado aplicável e o time que dá a saída. Mostrar o resultado antes da contagem. No solo, o jogo pode fazer a escolha se vencer o sorteio.

#### Estado, dados e propriedade

| Registro | Dados e regras |
|---|---|
| Configuração v1 | `version`, `kind`, `access`, `format`, `teamSize`, `durationSeconds`, `series`, `difficulty`, `fillWithBots`, `field` (tamanho, gramado, iluminação) e `ballModel`. |
| Sala online | ID, anfitrião, status, configuração v1 e participantes. Cada vaga ocupada indica identificador, time e se é pessoa ou bot. Espectadores ficam fora da escalação. Validar gramado e bola contra os catálogos na integração. |
| Estado da partida | Criada → aguardando → pronta → em jogo → encerrada. Pronta pode voltar a aguardando se alguém sair ou se as regras mudarem. Cancelada antes da largada e abandonada após a largada são estados finais. Travar regras e escalação inicial na largada. |
| Resultado online futuro | ID único por sessão, versão das regras, escalação humana/bot, horários, placar, motivo do fim e elegibilidade. O servidor decide a elegibilidade e aplica o resultado uma única vez. |
| Controles por jogador | Ordem, tamanho, posição e opacidade de Sprint, Chute e Power. Preferência da conta com cache local, separada das regras da sala. |
| Solo | Configuração e estado apenas em memória. Sem registro de sala, resultado ou estatísticas no Firebase. |

#### Elegibilidade inicial

Somente sessões concluídas com todos os participantes humanos do início ao fim podem gerar estatísticas competitivas. Substituir qualquer participante por bot durante o jogo invalida essa elegibilidade. No beta, o rating começa em partidas oficiais no formato Normal com resultado validado pelo servidor. Salas personalizadas humanas podem contribuir para histórico casual quando essa etapa for implementada. Chuva de Gols e Rei da Quadra ficam como formatos casuais.

### 1. Tela inicial e entrada online — visual e navegação

- [ ] Usar a tela inicial aprovada: avatar de jogadores online, **Jogar sozinho**, **Jogar online** e **Criar sala**.
- [x] Dentro de **Jogar online**, oferecer **Partida rápida** e **Encontrar sala**.
- [x] Em **Encontrar sala**, listar salas públicas aguardando ou em andamento, com times, duração, vagas, avatares e ações Entrar/Assistir.
- [x] Omitir salas marcadas como privadas do navegador. Autorização de sala privada e índice público ficam nas etapas 4 e 5.
- [x] Exibir estados vazios e de carregamento.

A partida rápida procura uma vaga em duelo público 1×1 ou cria uma sala de espera. A tela inicial mostra a atividade das salas públicas conhecidas. A lista de todos os jogadores online depende da presença da etapa 5.

### 2. Jogar sozinho — interface e lógica local

- [x] Configurar times, dificuldade, formato, duração quando aplicável e bola. Escolher gramado e iluminação após o sorteio.
- [x] Adaptar duração por formato. Até 3 gols fica sem duração visível. Gol de ouro mostra tempo máximo. Chuva de gols usa 90 segundos e campo curto.
- [x] Usar faixa horizontal de bolas, com seleção visível e prévia. Ajustar o modelo clássico para preto e branco.
- [x] Preencher vagas com companheiros e adversários controlados pelo jogo. A dificuldade muda frequência de decisão, precisão e uso do sprint e chute forte.
- [x] Mostrar o cara ou coroa, quem escolhe o campo e quem dá a saída.
- [x] Manter a sessão local. Placar final aparece na tela e a partida não grava sala, histórico ou estatísticas no Firebase.
- [ ] Calibrar dificuldade após partidas no navegador, com atenção aos duelos e ao posicionamento em equipes maiores.

### 3. Configurações pessoais dos controles — dados e HUD

- [x] Abrir “Meus controles” no lobby e durante a partida.
- [x] Ajustar o tamanho e a opacidade do conjunto e escolher a posição de **Sprint, Chute e Power** entre topo, esquerda e direita.
- [x] Mostrar prévia, permitir cancelar e restaurar o layout original.
- [x] Aplicar o ajuste pessoal no HUD e guardar em cache por conta. Manter o layout original até o jogador salvar uma personalização.
- [x] Preparar a sincronização individual em `admball/controlPreferences/{uid}` e suas regras no repositório.
- [x] Limitar escala e opacidade e organizar os botões em posições fixas com áreas mínimas de toque.
- [ ] Publicar o fragmento de regras no Firebase para habilitar a sincronização entre aparelhos.

### 4. Criar sala e lobby de espera — Firebase e interface

- [x] Criar sala aberta ou privada por código aleatório.
- [x] Configurar modo, tamanho, duração, bola, gramado, horário e jogo único ou melhor de três.
- [x] Abrir o lobby após criar e exibir regras, times, vagas, avatares e convite da sala privada.
- [x] Permitir ao anfitrião editar as regras enquanto aguarda, atualizar o resumo para todos e bloquear as mudanças na largada.
- [x] Preencher vagas com IA quando habilitado e registrar se houve uso de bots para a futura elegibilidade competitiva.
- [x] Integrar entrada, troca de time, espectador, saída e encerramento por desconexão do anfitrião.
- [ ] Publicar API e regras do Firebase e conferir o fluxo entre dois jogadores.

A tela de criação e o lobby estão integrados ao jogo. O acesso é escolhido na criação e as regras da partida são editáveis até a largada. A sala privada usa um código aleatório compartilhado pelo anfitrião, com entrada validada pela API e leitura restrita aos participantes pelas regras do Firebase. É preciso publicar a API e incorporar o fragmento de regras no projeto Firebase para habilitar esse fluxo no beta publicado.

### 5. Descoberta, presença e convites

- [x] Consultar o diretório público por status, com índice em `admball/rooms`. Salas privadas ficam em outro caminho.
- [x] Adicionar presença por sessão no Firebase e preferência separada para receber convites.
- [x] Mostrar jogadores online com avatares na tela inicial da etapa 1.
- [x] Guardar os tokens de push por instalação em uma área privada, com acesso pelo servidor. A listagem mostra apenas os dados de presença e disponibilidade.
- [x] Permitir que o anfitrião convide jogadores disponíveis e que o destinatário aceite ou recuse dentro do ADMBall.
- [x] Limpar presença e salas na desconexão e expirar convites em dois minutos. O cliente do destinatário remove os expirados ao acessar o jogo.
- [x] Registrar dispositivos no Expo e enviar avisos pelo Vercel. O toque abre a caixa de convites.
- [x] Pedir permissão de notificações na primeira abertura do app com a conta conectada, quando o aparelho ainda não tem uma decisão registrada.
- [x] Configurar FCM v1 no EAS para Android e cadastrar o `google-services.json` como arquivo `GOOGLE_SERVICES_JSON` nos ambientes `development`, `preview` e `production`.
- [x] Criar a chave APNs da equipe Apple no EAS.
- [ ] Vincular a chave APNs e o perfil de distribuição ao novo Bundle ID iOS `com.platze.bdd`.
- [x] Autorizar o acesso à sala privada no Firebase antes de iniciar a conexão WebRTC.
- [ ] Aplicar regras e publicar `/api/admball-push` junto com o site.
- [ ] Validar presença, convites e salas com duas contas após a publicação, incluindo a entrada autorizada e a conexão WebRTC.
- [ ] Gerar a build Android (`preview`) e a build iOS (`production`, via TestFlight) no final. Testar o pedido de permissão, o recebimento em segundo plano e a abertura da caixa de convites nas duas plataformas. Se a segurança reforçada de push estiver habilitada no Expo, configurar `EXPO_PUSH_ACCESS_TOKEN` no Vercel.

### 6. Contagem humana, resultados e proteção contra abuso

- [x] Registrar resultados de futebol casual entre contas humanas, em salas abertas ou privadas, com equipes completas, mesma escalação e mesmas regras ao longo da sessão. Excluir solo, confrontos com bots, outros minijogos e resultados do fluxo de campeonatos.
- [x] Gravar uma vez por `matchId` em `admball/humanResults`. A API verifica as contas, lê o placar da sala finalizada e grava equipes, formato, duração, horários e motivo de encerramento.
- [x] Aceitar empate como resultado concluído. A melhor de três gera um registro ao final da série. Abandono, série interrompida, perda de jogador da escalação ou participante desconectado na largada ou no encerramento excluem o resultado. Reconexão temporária com a mesma vaga pode contar se a escalação permanecer intacta.
- [x] Salvar os resultados como casuais. O navegador do anfitrião ainda executa a simulação. A validação de contas e regras prepara estatísticas casuais, e rating competitivo depende de uma fonte de resultado confiável.
- [ ] Publicar a API e as regras e validar com duas contas o registro único, incluindo uma partida por convite e uma partida com IA excluída do histórico de resultados humanos.

### 7. Estatísticas, pontuação, troféus e ranking

- [x] Mostrar ficha com avatar quando disponível, partidas humanas, vitórias, empates, derrotas, gols registrados, gols das equipes e troféus.
- [x] Classificar por pontos acumulados no período. Vitória vale 3, empate 1 e derrota 0. Desempate por vitórias e saldo de gols das equipes. Uma série vale uma sessão.
- [ ] Rating considera força relativa: calcular expectativa pelo rating médio das equipes; uma vitória contra equipe mais forte rende mais rating, derrota para equipe mais fraca tira mais. Empate atualiza conforme o resultado esperado.
- [ ] Usar um sistema estilo Elo como primeira versão simples; atualizar todos os humanos do time pela mesma mudança baseada na média dos lados. Reavaliar se houver muito jogo 1×1 versus times grandes.
- [x] Exibir troféus de primeira vitória, 10 partidas, 10 vitórias e três vitórias consecutivas no período selecionado.
- [x] Criar ranking da temporada atual e ranking geral, com ficha pela linha do jogador e atalho para a própria posição.
- [x] Usar somente registros humanos concluídos. Solo, IA e partidas incompletas ficam fora.
- [ ] Adicionar rankings por liga quando as partidas tiverem vínculo com uma liga, e títulos quando houver fechamento oficial de temporada.
- [ ] Publicar a rota e conferir os pontos, os troféus e a ficha com partidas reais do beta.

### 8. Personalização visual e novos formatos

- [x] Oferecer gramados listrados, uniforme, xadrez e diagonal com versões de dia e de noite, usando a mesma física.
- [x] Ampliar reações e mensagens rápidas e permitir silenciar cada grupo. Os limites de envio são aplicados tanto no cliente quanto pelo anfitrião.
- [x] Integrar prorrogação, Melhor de 3, Chuva de Gols e Rei da Quadra. No Rei da Quadra, o vencedor fica, o próximo da fila desafia e o anfitrião inicia o próximo duelo. Em caso de empate, os dois permanecem. O modo é casual.
- [ ] Conferir a rotação da fila com três jogadores após publicar o beta.

## Organização técnica atual

- O ADMBall já lê `admball/rooms` no Firebase Realtime Database para mostrar salas e usa `admball/signals` para sinalização WebRTC.
- WebRTC é transporte de jogo em tempo real, não mecanismo de diretório de salas.
- O lobby de sala já tem configurações de bola e cara ou coroa; a ideia é expandir o mesmo resumo e permitir edição controlada antes da largada.
- Preferências dos controles pertencem ao perfil do usuário; configurações da partida pertencem à sala; resultado final pertence a um registro imutável de partida.

## Publicação do beta

- [ ] Incorporar o fragmento de regras do Firebase e publicar o código do site e as APIs no Vercel pela branch de produção.
- [ ] Na pasta `app-2027`, gerar Android `preview` para APK de teste ou `production-apk` para APK usando o ambiente e o canal de produção. Usar `production` para o AAB da Play Store.
- [ ] Para iOS, gerar `production` e usar `--auto-submit` após configurar o app no App Store Connect e autorizar a submissão pelo EAS. O envio coloca a build no TestFlight.
- [ ] Conferir a API alvo, o suporte a páginas de 16 KB, a assinatura e o relatório da faixa de teste no Play Console usando o AAB final.
- [ ] Validar salas, resultados, ranking e notificações no beta com contas e aparelhos separados.
