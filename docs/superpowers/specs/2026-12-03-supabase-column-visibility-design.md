# Personalização das colunas do Explorador Supabase

## Intenção
Permitir que a pessoa escolha quais colunas aparecem na tabela visual de registros, facilitando a leitura de tabelas largas no celular.

## Objetivo
- Exibir um controle de seleção baseado nas colunas reais da página/tabela carregada.
- Permitir marcar todas e limpar a seleção.
- Aplicar a seleção somente à renderização visual da tabela de registros.
- Manter a escolha enquanto o usuário navega entre páginas e aplica filtros ou ordenação na mesma tabela.

## Fora do escopo
- Não alterar SQL, dados, esquema, permissões ou políticas RLS.
- Não limitar nem alterar as colunas recebidas pelo endpoint.
- Não alterar os detalhes completos de um registro, CSV ou JSON nesta primeira etapa.
- Não persistir a seleção após trocar de tabela, projeto ou reiniciar o aplicativo.

## Segurança e comportamento
- A seleção é exclusivamente local e visual.
- Valores das células e nomes de colunas continuam inseridos no DOM por APIs seguras como textContent.
- Ao trocar de tabela, limpar filtros não deve inadvertidamente apagar a seleção; a seleção será reiniciada quando a tabela mudar.
- Se nenhuma coluna estiver marcada, a tabela não deve parecer vazia: mostrar aviso e permitir marcar colunas novamente.
- Se uma coluna selecionada não existir na resposta atual, ignorá-la; se a seleção ficar vazia, mostrar o aviso.
- A seleção padrão inicial inclui todas as colunas, respeitando o limite atual de 30 colunas exibidas.

## Critérios de aceite
1. Depois de carregar colunas e registros, o usuário consegue marcar/desmarcar colunas.
2. "Marcar todas" seleciona todas as colunas disponíveis na tabela.
3. "Limpar seleção" oculta todas as colunas e mostra orientação clara.
4. Filtros, ordenação e paginação preservam a seleção na mesma tabela.
5. Trocar de tabela reinicia a seleção para todas as colunas da nova tabela.
6. SQL executado, dados do banco e exportações CSV/JSON permanecem inalterados.
7. Testes automatizados cobrem seleção padrão, parcial, vazia, colunas ausentes e limite de 30 colunas.
