# AUTO AI Bridge — pareamento seguro de dispositivo

## Objetivo

Implementar o pareamento entre o AUTO Android e o Worker sem aceitar tokens pessoais do GitHub, sem enviar segredos do Android ao navegador e sem permitir que um código temporário seja reutilizado.

A implementação deve permanecer na branch `auto-ai-bridge`. Não publicar Worker, não executar migrações remotas e não alterar a branch `main` sem autorização explícita.

## Modelo de segurança

- A identidade autorizadora é obtida exclusivamente pelo OAuth GitHub já configurado no Worker.
- O OAuth solicita somente `read:user`; não solicitar acesso a repositórios nem permissões de escrita.
- O segredo de prova do aparelho é gerado no AUTO, armazenado localmente e nunca enviado em claro ao navegador.
- O navegador recebe somente o desafio SHA-256 desse segredo.
- O Durable Object SQLite coordena o estado temporário e consome cada autorização de forma atômica.
- A credencial permanente do dispositivo continua armazenada como hash no KV; nunca armazenar a credencial em texto claro no Worker.
- O pareamento antigo por token pessoal do GitHub permanece permanentemente desativado.

## Fluxo implementado na branch (aguardando validação)

1. O plugin nativo do AUTO gera um segredo aleatório de 32 bytes e um identificador aleatório do dispositivo. O segredo fica somente na memória do processo durante o pareamento; a credencial permanente recebida ao final é criptografada com AES-GCM usando chave do Android Keystore.
2. O AUTO calcula SHA-256 do segredo e envia `deviceId` e `challenge` para `POST /device/register`; o Worker devolve `pairingId` e `authorizationUrl`. O segredo original nunca é enviado nessa etapa.
3. O Worker cria um estado OAuth aleatório, guarda no Durable Object o estado, o verificador PKCE e os dados temporários do dispositivo, com validade máxima de 5 minutos, e redireciona ao GitHub.
4. O plugin Android valida host, caminho, Client ID, callback, escopo, PKCE S256 e state antes de abrir `authorizationUrl` no navegador. O callback `/callback` existente tenta primeiro retomar o OAuth MCP; quando o estado aleatório tem o formato reservado ao pareamento e não pertence ao fluxo MCP, encaminha ao coordenador de pareamento. O fluxo OAuth MCP permanece separado.
5. O Worker troca o código OAuth, consulta `GET /user` e compara o ID imutável com `ALLOWED_GITHUB_USER_ID`. Só a conta autorizada pode aprovar o pareamento.
6. O Worker marca o pedido como aprovado no Durable Object. A autorização expira em 5 minutos e não pode ser aprovada novamente.
7. O AUTO consulta `POST /device/pair/status` enviando `pairingId` e o segredo original por HTTPS. O Worker calcula SHA-256, confere o desafio e o Durable Object consome a autorização em uma operação atômica. Respostas para desafio incorreto não distinguem pedido pendente de aprovado.
8. Após o consumo, o Worker emite uma credencial aleatória do dispositivo, grava somente o hash no KV e entrega a credencial uma única vez ao AUTO. Se a resposta se perder depois do consumo, o usuário inicia um novo pareamento; nunca reabrir a autorização consumida.

## Requisitos do Durable Object

- Classe SQLite dedicada, registrada por uma migração versionada no `wrangler.jsonc`.
- Um objeto determinístico para a conta autorizada, pois este projeto é de uso individual.
- Um identificador determinístico de Durable Object para a conta autorizada; os pedidos são isolados por `pairingId` e estado OAuth único.
- Rotas implementadas: `POST /device/register`, `POST /device/pair/status` e callback OAuth compartilhado `/callback`.
- Transições permitidas: `pending` → `approved` → `consumed`; pedidos expirados ou negados não podem voltar a estados ativos.
- Consumo com `UPDATE ... WHERE status = 'approved' AND expires_at > ? RETURNING ...` ou transação equivalente, de modo que solicitações simultâneas não consigam consumir o mesmo pedido.
- Validar formato e tamanho de todos os identificadores antes de consultar SQLite.
- Limitar tentativas de consulta por pedido; nunca registrar segredo, código OAuth, PKCE verifier ou credencial em logs.
- Limpar registros expirados sem depender de memória local.
- Não usar KV como mecanismo de exclusão mútua: sua consistência eventual não garante consumo único.

## Limites de tempo e tentativas

- Pedido de pareamento: 5 minutos.
- Estado OAuth: 5 minutos e uso único.
- Segredo do aparelho: 32 bytes aleatórios, codificados em base64url quando transportado.
- Desafio armazenado: SHA-256 em hexadecimal.
- Limitar cada pedido a 60 consultas de confirmação; desafio incorreto e estado ainda pendente retornam a mesma resposta genérica.
- Usar alarm do Durable Object para remover registros expirados e reagendar a próxima expiração.

## Plano gratuito e custo

Usar somente Durable Objects com armazenamento SQLite. Segundo a tabela oficial consultada em 2026-12-08, o plano Workers Free inclui 100.000 requisições por dia, 13.000 GB-s por dia, 5 milhões de linhas lidas por dia, 100.000 linhas escritas por dia e 5 GB de armazenamento total. Ao exceder um limite gratuito, operações desse tipo falham; não há cobrança de excedente no plano Free. A implementação deve permanecer dentro desses limites e não alterar o plano ou habilitar faturamento.

Fonte: https://developers.cloudflare.com/durable-objects/platform/pricing/

## Testes obrigatórios

- Estado OAuth válido só pode ser consumido uma vez.
- Estado OAuth expirado, desconhecido ou adulterado é rejeitado.
- Somente o ID GitHub autorizado aprova o pareamento.
- Desafio do dispositivo incorreto não revela se há pedido pendente ou aprovado.
- Pareamento expirado não emite credencial.
- Duas tentativas concorrentes não conseguem consumir o mesmo pedido.
- A credencial emitida é aleatória; somente seu hash é persistido no KV.
- Repetir a confirmação depois do consumo não emite outra credencial.
- Falhas de armazenamento não deixam o pedido em estado parcialmente aprovado.
- O fluxo OAuth MCP atual, incluindo PKCE e escopo `mcp:read`, continua funcionando.
- O endpoint antigo não aceita token pessoal do GitHub.
- Testes de regressão da bridge e compilação do APK permanecem aprovados.

## Etapas de implementação

1. Criar testes unitários para as transições e consumo concorrente.
2. Implementar a classe SQLite e seus métodos RPC.
3. Adicionar binding e migração local no Wrangler.
4. Integrar o fluxo OAuth e as rotas de pareamento.
5. Testar localmente e via GitHub Actions.
6. Fazer revisão de segurança e de custos.
7. Só depois de autorização explícita, avaliar migração/deploy remoto.

## Estado

Este documento especifica o desenho aprovado para implementação. O pareamento continua desativado até todos os testes e a revisão de segurança serem concluídos.
