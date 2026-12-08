# Superfície: entrada

- **Modo:** Operate — escolher como acessar o jogo.
- **Público:** jogador que já conhece a competição e jogador convidado.
- **Trabalho principal:** entrar com uma conta ou iniciar o cadastro.
- **Direção:** fotografia real de estádio ao anoitecer; emblema original enviado pelo administrador em primeiro plano; azul profundo com verde e amarelo da marca.
- **Hierarquia:** nome da competição → emblema → chamada curta → entrar → criar conta → nota de aprovação.
- **Comportamento:** Entrar abre `/entrar`; Criar conta abre `/cadastro`; os dois formulários validam o formato localmente, mas nunca fingem autenticação ou envio enquanto Firebase não estiver integrado.
- **Voz:** futebol de grupo, direta e brasileira; sem chamada de pré-temporada ou ano em destaque.
- **Dados:** não exibir estatísticas, rodada ou prazo nesta tela sem leitura real da temporada.
