window.AUTO = window.AUTO || {};
window.AUTO.macroDroid = {
  plugin:null, listener:null, ready:false, commandReady:false,
  commandAction:"com.juliocezar.auto.COMMAND", eventAction:"com.juliocezar.auto.EVENT",
  async init() {
    this.plugin=window.AUTO.nativePlugins?.AutoMacroBridge||null;
    this.bindControls();
    if(!window.Capacitor?.isNativePlatform?.()||!this.plugin){
      window.AUTO.logs?.add("Ponte MacroDroid disponível somente no APK atualizado.","warning");
      this.updateDisplay(false); return false;
    }
    try {
      this.listener=await this.plugin.addListener("commandReceived",data=>{this.handleCommand(data).catch(()=>{});});
      this.ready=true;
      try { await this.plugin.prepareCommandToken(); this.commandReady=true; }
      catch(error){this.commandReady=false;window.AUTO.logs?.add("Não foi possível preparar o token seguro do MacroDroid.","error");}
      this.updateDisplay(true); window.AUTO.logs?.add("Ponte MacroDroid ativada."); return true;
    } catch(error) {
      this.updateDisplay(false); window.AUTO.logs?.add("Não foi possível iniciar a ponte MacroDroid.","error"); return false;
    }
  },
  bindControls() {
    const copy=document.getElementById("macroDroidCopyToken");
    const regenerate=document.getElementById("macroDroidRegenerateToken");
    const test=document.getElementById("macroDroidTestConnection");
    if(copy&&copy.dataset.bound!=="true"){copy.dataset.bound="true";copy.addEventListener("click",()=>this.copyToken());}
    if(regenerate&&regenerate.dataset.bound!=="true"){regenerate.dataset.bound="true";regenerate.addEventListener("click",()=>this.regenerateToken());}
    if(test&&test.dataset.bound!=="true"){test.dataset.bound="true";test.addEventListener("click",()=>this.testConnection());}
  },
  updateDisplay(active) {
    const status=document.getElementById("macroDroidStatus"); if(!status)return;
    status.textContent=!active?"Disponível após atualizar o APK":this.commandReady
      ?"Conectado ao Android • comandos protegidos por token"
      :"Ponte conectada, mas o token seguro ainda não foi preparado";
  },
  async copyToken() {
    const status=document.getElementById("macroDroidTokenStatus"),button=document.getElementById("macroDroidCopyToken");
    if(!this.plugin||typeof this.plugin.copyCommandToken!=="function"){if(status)status.textContent="Atualize o AUTO para usar o token protegido do MacroDroid.";return false;}
    if(button)button.disabled=true;
    try{await this.plugin.copyCommandToken();this.commandReady=true;if(status)status.textContent="Token copiado. Cole-o no extra String chamado token no MacroDroid.";this.updateDisplay(true);return true;}
    catch(error){if(status)status.textContent="Não foi possível copiar o token seguro. Tente novamente.";return false;}
    finally{if(button)button.disabled=false;}
  },
  async regenerateToken() {
    const status=document.getElementById("macroDroidTokenStatus"),button=document.getElementById("macroDroidRegenerateToken");
    if(!this.plugin||typeof this.plugin.regenerateCommandToken!=="function"){if(status)status.textContent="Atualize o AUTO para usar o token protegido do MacroDroid.";return false;}
    if(!window.confirm("Gerar um novo token? O anterior deixará de funcionar e você precisará atualizá-lo no MacroDroid."))return false;
    if(button)button.disabled=true;
    try{await this.plugin.regenerateCommandToken();this.commandReady=true;if(status)status.textContent="Novo token copiado. Atualize o extra token em todas as automações do MacroDroid.";this.updateDisplay(true);return true;}
    catch(error){if(status)status.textContent="Não foi possível gerar o novo token. Tente novamente.";return false;}
    finally{if(button)button.disabled=false;}
  },
  async handleCommand(data) {
    const command=String(data?.command||"");let success=false,result="Comando não reconhecido.";
    try{
      switch(command){
        case "get_battery":success=await window.AUTO.device.getBattery();result=success?(document.getElementById("batteryResult")?.textContent||"Bateria consultada."):"Falha ao consultar bateria.";break;
        case "get_location":success=await window.AUTO.device.getLocation();result=success?(document.getElementById("locationResult")?.textContent||"Localização obtida."):"Falha ao obter localização.";break;
        case "vibrate":success=await window.AUTO.device.vibrate();result=success?"Vibração executada.":"Falha ao vibrar.";break;
        case "send_notification":
          if(!data.title||!data.message){result="Informe os extras title e message.";break;}
          success=await window.AUTO.notifications.send(("Via MacroDroid: "+data.title).slice(0,120),data.message);
          result=success?"Notificação enviada.":"Falha ao enviar notificação.";break;
        case "get_status":success=true;result=navigator.onLine?"online":"offline";break;
      }
    }catch(error){result="Erro ao executar o comando.";}
    window.AUTO.logs?.add("MacroDroid → AUTO: "+command+(success?" (OK)":" (falhou)"),success?"info":"warning");
    await this.sendEvent("command_result",{command,result,success,requestId:String(data?.requestId||"")});
  },
  async sendEvent(event,extras={}) {
    if(!this.ready||!this.plugin)return false;
    try{await this.plugin.sendEvent({event,extras});window.AUTO.logs?.add("AUTO → MacroDroid: "+event);return true;}
    catch(error){window.AUTO.logs?.add("Falha ao enviar evento ao MacroDroid.","error");return false;}
  },
  async testConnection(){return this.sendEvent("auto_ready",{message:"AUTO está ativo e conectado ao MacroDroid."});}
};
