const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const html=fs.readFileSync("www/sections/macrodroid.html","utf8");
const source=fs.readFileSync("www/js/macrodroid.js","utf8");
const workflow=fs.readFileSync(".github/workflows/build-apk.yml","utf8");

test("tela oferece ações explícitas de cópia e regeneração do token",()=>{
 for(const id of ["macroDroidCopyToken","macroDroidRegenerateToken","macroDroidTokenStatus","macroDroidTestConnection"])assert.ok(html.includes('id="'+id+'"'));
 assert.doesNotMatch(html,/\bonclick\s*=/i);
 assert.match(html,/requestId/);assert.match(source,/prepareCommandToken/);
 assert.match(source,/copyCommandToken/);assert.match(source,/regenerateCommandToken/);
});
test("notificações recebidas identificam sua origem",async()=>{
 let notification;
 const context={window:{AUTO:{
  device:{getBattery:async()=>true,getLocation:async()=>true,vibrate:async()=>true},
  notifications:{send:async(title,message)=>{notification={title,message};return true;}},
  logs:{add:()=>{}}
 }},document:{getElementById:()=>({textContent:""})},navigator:{onLine:true}};
 vm.runInNewContext(source,context);
 await context.window.AUTO.macroDroid.handleCommand({command:"send_notification",title:"Aviso",message:"Mensagem",requestId:"id-1"});
 assert.deepEqual(notification,{title:"Via MacroDroid: Aviso",message:"Mensagem"});
});
test("workflow executa os testes unitários Java da ponte",()=>{
 assert.match(workflow,/MacroCommandGuard\.java/);assert.match(workflow,/MacroCommandGuardTest\.java/);
 assert.match(workflow,/testDebugUnitTest/);
});

test("comandos recebidos devolvem resultado ao MacroDroid com requestId",async()=>{
 const sent=[];
 const context={window:{AUTO:{
  device:{getBattery:async()=>true,getLocation:async()=>true,vibrate:async()=>true},
  notifications:{send:async()=>true},
  logs:{add:()=>{}}
 }},document:{getElementById:()=>({textContent:""})},navigator:{onLine:true}};
 vm.runInNewContext(source,context);
 const bridge=context.window.AUTO.macroDroid;
 bridge.plugin={sendEvent:async payload=>{sent.push(payload);return {sent:true};}};
 bridge.ready=true;
 await bridge.handleCommand({command:"get_status",requestId:"status-test-001"});
 assert.equal(sent.length,1);
 assert.equal(sent[0].event,"command_result");
 assert.equal(sent[0].extras.command,"get_status");
 assert.equal(sent[0].extras.requestId,"status-test-001");
 assert.equal(sent[0].extras.success,true);
 assert.equal(sent[0].extras.result,"online");
});
