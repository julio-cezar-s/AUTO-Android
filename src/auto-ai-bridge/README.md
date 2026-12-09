# AUTO AI Bridge — servidor MCP

Esta pasta contém o Worker remoto e a integração de pareamento do AUTO AI Bridge. O desenvolvimento permanece exclusivamente na branch `auto-ai-bridge`; não fazer deploy nem migração remota sem autorização explícita.

## Estado atual

- Transporte MCP HTTP com JSON-RPC e escopo `mcp:read`.
- Login MCP por GitHub separado do consentimento do cliente MCP, com PKCE.
- Identidade GitHub restrita pelo ID imutável configurado em `ALLOWED_GITHUB_USER_ID`.
- Ferramenta `auto_get_device_status` somente leitura, limitada a métricas técnicas permitidas.
- Pareamento Android em implementação: `POST /device/register`, confirmação em `POST /device/pair/status` e callback OAuth compartilhado `/callback`.
- Durable Object SQLite coordena estados de pareamento, consumo único, limite de 60 tentativas e limpeza por alarm.
- Credencial permanente do aparelho é aleatória; somente seu hash é armazenado no KV.
- O endpoint antigo que aceitava token pessoal do GitHub permanece desativado.
- O plugin Android foi atualizado para o novo fluxo nativo: segredo aleatório em memória, desafio SHA-256, OAuth no navegador, confirmação HTTPS e credencial criptografada pelo Android Keystore. Os testes de CI, segurança e runtime Cloudflare passaram; ainda falta o teste real no aparelho e a validação contra a versão atual do Worker. Nenhum deploy desta versão foi executado.

## Testes

Na raiz do repositório:

```sh
npm run test:bridge
```

A workflow `Testes AUTO AI Bridge` também valida o bundle com `wrangler deploy --dry-run` e executa testes no runtime Cloudflare. A etapa de dry-run não publica o Worker.

## Segurança e publicação

- Não enviar tokens GitHub pessoais do aparelho ao Worker.
- Não colocar segredos no código, configuração versionada, testes ou logs.
- Não habilitar faturamento, plano pago ou serviços pagos.
- Não executar `wrangler deploy`, migrações remotas ou alterar a branch `main` sem autorização explícita.
- Não considerar o pareamento pronto até o cliente Android, os testes de integração OAuth e a revisão de segurança estarem concluídos.
