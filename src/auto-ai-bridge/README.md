# AUTO AI Bridge — servidor MCP

Esta pasta contém a base do servidor remoto do AUTO AI Bridge. O servidor ainda não está publicado.

## Estado atual

- Transporte HTTP MCP sem estado, com JSON-RPC.
- Inicialização, ping e listagem de ferramentas.
- Endpoint de saúde em `GET /health`.
- Limite de 64 KiB para o corpo de cada requisição, com leitura em fluxo.
- Verificação de Origin para reduzir risco de DNS rebinding.
- Sem CORS aberto, sem armazenamento persistente e sem bindings de serviços Cloudflare.
- Chamadas de ferramentas respondem com bloqueio até a autenticação OAuth estar pronta.
- Nenhuma ferramenta de dados está registrada.

## Desenvolvimento local

O Worker usa o arquivo `wrangler.jsonc`. Para executar localmente, instale Wrangler em ambiente de desenvolvimento e rode:

```sh
npx wrangler dev --config wrangler.jsonc
```

A verificação de saúde local fica em `http://localhost:8787/health`; o endpoint MCP é `http://localhost:8787/mcp`.

## Testes

Na raiz do repositório:

```sh
npm run test:bridge
```

## Autenticação planejada

A primeira versão usará **GitHub como único provedor de login**. O GitHub identifica a conta; o OAuth do AUTO AI Bridge concede separadamente acesso ao cliente MCP, somente leitura. Não serão solicitadas permissões a repositórios.

Cloudflare Access não será exigido junto com o GitHub no endpoint MCP. Poderá ser avaliado futuramente para rotas administrativas, se continuar gratuito e não impedir clientes MCP remotos.

## Segurança e publicação

Não há segredos ou credenciais neste diretório. Não publique este Worker antes de concluir OAuth 2.1, autorização por escopo e testes de segurança. Não use `wrangler deploy` nesta fase.

O projeto não cria KV, D1, R2, Durable Objects, domínio personalizado, plano pago ou integração com OpenAI API. O nome e a configuração do Worker são apenas preparação local; nada foi provisionado na conta Cloudflare.
