# AUTO AI Bridge — arquitetura inicial

## Objetivo

Adicionar ao AUTO-Android uma ponte opcional para que clientes compatíveis com MCP possam consultar, com autorização explícita, informações disponibilizadas pelo AUTO. O desenvolvimento desta funcionalidade ocorre exclusivamente na branch `auto-ai-bridge`.

## Decisões e limites

- Repositório: `julio-cezar-s/AUTO-Android`.
- Branch de trabalho: `auto-ai-bridge`, criada a partir de `main`.
- A branch `main` não será modificada durante esta implementação.
- Meta de custo: R$ 0,00. Usar somente quotas e serviços gratuitos; não habilitar faturamento, plano pago, domínio ou API paga. Se um recurso exigir pagamento ou upgrade, interromper e propor alternativa gratuita.
- O aplicativo não chamará a OpenAI API; não será necessária chave de API da OpenAI para o protocolo MCP.
- A documentação atual do ChatGPT informa que contas Free não podem conectar servidores MCP personalizados. A ponte será testada inicialmente com um cliente MCP gratuito compatível. Não prometer conexão direta com ChatGPT Free.
- A primeira versão será estritamente somente leitura. Nenhuma ferramenta poderá editar, excluir, publicar, executar SQL de escrita, disparar deploys ou alterar configurações.
- Credenciais atualmente armazenadas no Android Keystore não serão copiadas para o Worker, logs, repositório ou mensagens.
- Nenhum segredo será incluído no código, arquivos de configuração versionados, testes ou logs.

## Identidade e login — decisão da primeira versão

- Provedor de identidade inicial: **GitHub somente**.
- O GitHub será usado exclusivamente para autenticar a pessoa que está autorizando o cliente MCP. O login não concede permissões aos repositórios.
- Solicitar somente os escopos mínimos necessários para identificar a conta; não solicitar `repo`, `workflow`, `admin:*` ou permissões de escrita.
- A autorização do AUTO será separada do login: exigir consentimento por cliente MCP, escopo `mcp:read`, audiência vinculada ao endpoint MCP, PKCE S256, tokens curtos e revogação.
- Restringir o acesso à conta GitHub autorizada por identificador imutável configurado como segredo/variável de ambiente, nunca por nome de usuário fornecido pelo navegador.
- **Cloudflare Access não será uma segunda autenticação obrigatória na primeira versão.** Ele é uma camada de acesso de borda, não um segundo provedor de identidade equivalente dentro do mesmo fluxo OAuth MCP. Exigir os dois poderia bloquear clientes MCP remotos e acrescentaria configuração sem benefício proporcional para este uso individual.
- A arquitetura poderá aceitar Cloudflare Access futuramente como proteção opcional de rotas administrativas ou de operação, desde que compatível com clientes MCP e sem custo adicional. Não será colocado na frente do endpoint MCP nesta versão.
- Não armazenar nem expor token GitHub de acesso a repositórios. O token upstream, se existir, não receberá escopos de repositório e não será enviado ao cliente MCP.

## Arquitetura em fases

### Fase 1 — base local e segura

1. Criar módulo isolado do AUTO AI Bridge dentro do repositório.
2. Definir contrato de mensagens e ferramentas MCP.
3. Implementar validação de entrada, limites de tamanho, erros seguros e logs sem dados sensíveis.
4. Criar testes automatizados para entradas inválidas, limites, ferramentas desconhecidas e bloqueio de operações de escrita.
5. Não publicar Worker nem alterar recursos da conta Cloudflare nesta fase.

### Fase 2 — servidor remoto gratuito

1. Preparar Cloudflare Worker compatível com MCP sobre HTTP.
2. Preparar OAuth 2.1 e validação de tokens, com escopos mínimos.
3. Usar somente recursos confirmadamente disponíveis no plano Free.
4. Não criar banco, KV, Durable Object ou outro recurso pago sem verificar antes os limites e a necessidade.
5. Não configurar upgrade automático ou faturamento. Se o painel exigir pagamento, parar.

### Fase 3 — integração com o aplicativo

1. Criar tela de conexão desativada por padrão.
2. Exigir consentimento explícito para cada categoria de dados.
3. Não expor tokens do GitHub, Supabase ou Cloudflare ao cliente MCP.
4. Preferir operações iniciadas pelo usuário e respostas limitadas, evitando um canal remoto permanente para o telefone.
5. Implementar desconexão e revogação de sessão.

### Fase 4 — ferramentas somente leitura

Adicionar uma por vez, com escopos separados e testes:
- estado básico da conexão;
- informações de diagnóstico não sensíveis do AUTO;
- consultas explicitamente autorizadas aos serviços já integrados.

A exposição de dados de projetos e serviços externos dependerá de uma revisão específica de credenciais e permissões antes de ser implementada.

## Requisitos de segurança

- Negar por padrão: ferramenta não registrada, escopo ausente ou token inválido resulta em bloqueio.
- Verificar emissor, audiência, validade, escopos e expiração de cada token.
- Não aceitar URLs arbitrárias fornecidas pelo cliente como destino de requisições.
- Aplicar limites de tamanho, paginação, tempo e frequência.
- Redigir tokens, cabeçalhos de autorização, dados pessoais e conteúdo sensível dos logs.
- Não incluir credenciais reais em fixtures ou testes.
- Não permitir ferramentas de escrita na versão inicial, mesmo que o usuário tenha permissões de escrita nos serviços conectados.

## Critérios de aceite

- Testes automatizados aprovados.
- Tokens inválidos, expirados ou sem escopo são rejeitados.
- Nenhuma ferramenta de escrita está registrada ou acessível.
- Nenhuma credencial é persistida em texto claro ou enviada ao cliente MCP.
- O projeto funciona sem chave da OpenAI e sem serviço pago.
- Toda alteração permanece nesta branch até revisão e autorização explícita para integrar à `main`.

## Estado

- Branch criada a partir de `main`.
- Documento de arquitetura inicial.
- Nenhum deploy desta versão da bridge foi executado; o endpoint remoto pode conter uma versão anterior e não deve ser considerado atualizado.
- Nenhuma configuração de faturamento foi alterada e nenhuma credencial foi transferida.
