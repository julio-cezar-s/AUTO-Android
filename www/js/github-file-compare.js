window.AUTO = window.AUTO || {};

window.AUTO.githubFileCompare = {
  initialized: false,
  maxBytes: 1024 * 1024,
  maxLines: 800,
  element(id) { return document.getElementById(id); },
  setStatus(message) { const node=this.element("githubCompareStatus"); if(node) node.textContent=message; },
  encodedRepository(repository) { return String(repository||"").split("/").map(encodeURIComponent).join("/"); },
  normalizePath(value) {
    const parts=String(value||"").trim().replace(/\\/g,"/").split("/").filter(Boolean);
    if(!parts.length || parts.some(part=>part==="."||part===".."||part.includes("?")||part.includes("#"))) throw new Error("Informe um caminho de arquivo válido, sem . ou ..");
    return parts.join("/");
  },
  open() {
    const modal=this.element("githubFileCompareModal");
    if(!modal) return;
    modal.hidden=false; modal.setAttribute("aria-hidden","false"); document.body.classList.add("github-modal-open");
    this.loadBranches();
  },
  close() {
    const modal=this.element("githubFileCompareModal");
    if(modal) { modal.hidden=true; modal.setAttribute("aria-hidden","true"); }
    document.body.classList.remove("github-modal-open");
  },
  async loadBranches() {
    const monitor=window.AUTO.githubMonitor;
    const repo=this.element("githubRepository")?.value || monitor?.defaultRepository;
    const status=this.element("githubCompareStatus");
    if(!monitor||!repo) { this.setStatus("Selecione um repositório no monitor GitHub."); return; }
    this.setStatus("Carregando branches...");
    try {
      const data=await monitor.request("/repos/"+this.encodedRepository(repo)+"/branches?per_page=100");
      const branches=Array.isArray(data)?data:[];
      const details=await monitor.request("/repos/"+this.encodedRepository(repo));
      const preferred=localStorage.getItem(monitor.branchStorageKey)||details.default_branch||"";
      ["githubCompareBranchA","githubCompareBranchB"].forEach(id=>{
        const select=this.element(id); if(!select) return;
        select.replaceChildren();
        branches.forEach(branch=>{
          const option=document.createElement("option"); option.value=branch.name; option.textContent=branch.name; select.appendChild(option);
        });
        if(preferred && branches.some(branch=>branch.name===preferred)) select.value=preferred;
      });
      this.setStatus(branches.length+" branch(es) carregada(s).");
    } catch(error) { this.setStatus("Não foi possível carregar branches: "+(error.message||error)); }
  },
  async readFile(repository, branch, path) {
    const monitor=window.AUTO.githubMonitor;
    const safePath=this.normalizePath(path);
    const encodedPath=safePath.split("/").map(encodeURIComponent).join("/");
    const data=await monitor.request("/repos/"+this.encodedRepository(repository)+"/contents/"+encodedPath+"?ref="+encodeURIComponent(branch));
    if(!data || data.type!=="file" || typeof data.content!=="string") throw new Error("O caminho não corresponde a um arquivo disponível nesta branch.");
    if(Number(data.size||0)>this.maxBytes) throw new Error("Arquivo acima de 1 MB. Escolha arquivos menores para manter o comparador leve.");
    if(data.encoding!=="base64") throw new Error("Formato de conteúdo não suportado pelo comparador.");
    const binary=atob(data.content.replace(/\s/g,""));
    const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
    const content=new TextDecoder("utf-8",{fatal:false}).decode(bytes);
    if(content.includes("\u0000")) throw new Error("Arquivo binário não pode ser comparado como texto.");
    const lines=content.replace(/\r\n/g,"\n").replace(/\r/g,"\n").split("\n");
    if(lines.length>this.maxLines) throw new Error("Arquivo com mais de "+this.maxLines+" linhas. Reduza o tamanho para comparar sem sobrecarregar o celular.");
    return {path:safePath,branch,lines};
  },
  buildDiff(a,b) {
    const n=a.length,m=b.length,width=m+1;
    const table=new Uint16Array((n+1)*width);
    for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--) {
      table[i*width+j]=a[i]===b[j]?table[(i+1)*width+j+1]+1:Math.max(table[(i+1)*width+j],table[i*width+j+1]);
    }
    const result=[]; let i=0,j=0;
    while(i<n||j<m) {
      if(i<n&&j<m&&a[i]===b[j]) { result.push({type:"same",line:a[i],number:j+1}); i++;j++; }
      else if(i<n&&(j===m||table[(i+1)*width+j]>=table[i*width+j+1])) { result.push({type:"removed",line:a[i],number:i+1}); i++; }
      else { result.push({type:"added",line:b[j],number:j+1}); j++; }
    }
    return result;
  },
  renderDiff(diff) {
    const container=this.element("githubCompareResults");
    if(!container) return;
    container.replaceChildren();
    if(!diff.some(row=>row.type!=="same")) { container.textContent="Os arquivos são idênticos."; return; }
    const fragment=document.createDocumentFragment();
    diff.slice(0,600).forEach(row=>{
      const line=document.createElement("div"); line.className="github-diff-row "+row.type;
      const mark=document.createElement("span"); mark.className="github-diff-mark"; mark.textContent=row.type==="added"?"+":row.type==="removed"?"−":" ";
      const number=document.createElement("span"); number.className="github-diff-number"; number.textContent=String(row.number);
      const content=document.createElement("span"); content.textContent=row.line || " ";
      line.append(mark,number,content); fragment.appendChild(line);
    });
    container.appendChild(fragment);
    if(diff.length>600) { const note=document.createElement("p"); note.textContent="Exibição limitada às primeiras 600 linhas de diferença."; container.appendChild(note); }
  },
  async compare() {
    const button=this.element("githubCompareRun");
    const monitor=window.AUTO.githubMonitor;
    const repository=this.element("githubRepository")?.value||monitor?.defaultRepository;
    const branchA=this.element("githubCompareBranchA")?.value;
    const branchB=this.element("githubCompareBranchB")?.value;
    const pathA=this.element("githubComparePathA")?.value||"";
    const pathB=this.element("githubComparePathB")?.value||"";
    const summary=this.element("githubCompareSummary");
    const results=this.element("githubCompareResults");
    if(!branchA||!branchB||!pathA.trim()||!pathB.trim()) { this.setStatus("Escolha as duas branches e informe os dois caminhos."); return; }
    if(button) { button.disabled=true; button.textContent="COMPARANDO..."; }
    if(summary) { summary.hidden=true; summary.replaceChildren(); }
    if(results) results.textContent="Lendo os arquivos...";
    this.setStatus("Consultando arquivos no GitHub...");
    try {
      const [fileA,fileB]=await Promise.all([
        this.readFile(repository,branchA,pathA),
        this.readFile(repository,branchB,pathB)
      ]);
      const diff=this.buildDiff(fileA.lines,fileB.lines);
      this.renderDiff(diff);
      const added=diff.filter(row=>row.type==="added").length;
      const removed=diff.filter(row=>row.type==="removed").length;
      if(summary) {
        summary.replaceChildren();
        [fileA.branch+" • "+fileA.path,fileB.branch+" • "+fileB.path,"+"+added+" adicionadas","−"+removed+" removidas"].forEach(value=>{
          const badge=document.createElement("span"); badge.textContent=value; summary.appendChild(badge);
        });
        summary.hidden=false;
      }
      this.setStatus(added===0&&removed===0?"Comparação concluída: arquivos idênticos.":"Comparação concluída.");
    } catch(error) {
      if(results) results.textContent="Não foi possível comparar os arquivos.";
      this.setStatus(error.message||"Falha ao comparar os arquivos.");
    } finally { if(button) { button.disabled=false; button.textContent="COMPARAR AGORA"; } }
  },
  init() {
    if(this.initialized) return;
    this.initialized=true;
    this.element("githubOpenFileCompare")?.addEventListener("click",()=>this.open());
    this.element("githubCloseFileCompare")?.addEventListener("click",()=>this.close());
    this.element("githubCompareRun")?.addEventListener("click",()=>this.compare());
    this.element("githubFileCompareModal")?.querySelectorAll("[data-close-file-compare]").forEach(node=>node.addEventListener("click",()=>this.close()));
    document.addEventListener("keydown",event=>{ if(event.key==="Escape"&&!this.element("githubFileCompareModal")?.hidden) this.close(); });
  }
};
