# AUTO-Android
Central de Automações Android


## Integração segura com MacroDroid

1. No AUTO Android, abra a área MacroDroid e toque em COPIAR TOKEN DE SEGURANÇA. O token é criado no primeiro uso, armazenado criptografado com uma chave do Android Keystore e não é exibido em logs.
2. No MacroDroid, adicione a ação Send Intent e direcione-a ao aplicativo AUTO (com.juliocezar.auto), usando a ação com.juliocezar.auto.COMMAND.
3. Adicione os extras do tipo String: command (um comando documentado na tela do AUTO), token (cole o token copiado) e requestId (identificador exclusivo para cada execução; não reutilize IDs).
4. Para send_notification, adicione também title e message.
5. Se gerar um novo token no AUTO, substitua o valor do extra token em todas as automações. O token anterior deixa de ser aceito.

O aplicativo ignora silenciosamente comandos sem token válido, sem requestId, repetidos ou acima do limite de 10 comandos aceitos por minuto. O título de notificações recebidas por essa integração recebe o prefixo Via MacroDroid:.
