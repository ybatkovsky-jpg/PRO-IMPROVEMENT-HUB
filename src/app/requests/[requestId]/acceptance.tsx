import {useEffect,useState} from "react";
import {fetchAll} from "@/app/fetch-all";

export type WorkItem={
  id:string;request_id:string;requirement_version_id:string;title:string;description:string;
  role:string;assignee_id:string|null;implementer_id:string|null;status:string;version:number;
};
export type Submit=(path:string,data:object,conflict:string,success:string,onSaved?:()=>void)=>Promise<void>;
type Controls={busy:boolean;submit:Submit};
type Row={
  id:string;created_at:string;work_item_id?:string;requirement_version_id?:string;
  dependency_type?:string;predecessor_id?:string;successor_id?:string;
  evidence_type?:string;provenance_type?:string;tool_name?:string;tool_version?:string;
  environment_id?:string;exit_code?:number;artifact_sha256?:string;target_commit_sha?:string;
  source_uri?:string;command_or_scenario?:string;limitations?:string[];
  verdict?:string;findings?:string[];reviewed_commit_sha?:string;evidence_snapshot?:string[];
  decision_type?:string;rationale?:string;actor_id?:string;reviewer_id?:string;
};
type Result={state:"ok";items:Row[]}|{state:"denied"|"failed"|"expired"};

const verdicts:Record<string,string>={
  ACCEPTED:"Проверка пройдена",CHANGES_REQUIRED:"Нужны изменения",
  BLOCKED:"Проверка заблокирована",NOT_VERIFIABLE:"Невозможно проверить"
};
const decisions:Record<string,string>={
  ACCEPT:"Принять",ACCEPT_WITH_CONDITIONS:"Принять с условиями",
  RETURN:"Вернуть на доработку",DEFER:"Отложить",REJECT:"Отклонить",APPROVE_SCOPE:"Утвердить объём"
};
const evidenceTypes:Record<string,string>={
  MANUAL:"Ручная проверка",TEST:"Тест",BUILD:"Сборка",LINT:"Линтер",
  TYPECHECK:"Проверка типов",BROWSER:"Браузер",DOCUMENT:"Документ"
};
const options=(values:Record<string,string>)=>Object.entries(values).map(([value,label])=>
  <option key={value} value={value}>{label}</option>);
const field=(data:FormData,name:string)=>String(data.get(name)??"").trim();

function DependencyForm({work,works,busy,submit}:Controls & {work:WorkItem;works:WorkItem[]}){
  const candidates=works.filter(item=>item.id!==work.id);
  if(!candidates.length)return null;
  return <form className="workspace-form" data-testid={"dependency-form-"+work.id} onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    void submit("/api/v1/work-items/"+work.id+"/dependencies",{
      predecessorId:data.get("predecessorId"),dependencyType:data.get("dependencyType")
    },"Не удалось сохранить зависимость. Проверьте цикл и обновите досье.","Зависимость сохранена.");
  }}>
    <h3>Добавить зависимость · {work.title}</h3>
    <label>Предшествующая задача<select name="predecessorId" required defaultValue="">
      <option value="" disabled>Выберите предшествующую задачу</option>
      {candidates.map(item=><option key={item.id} value={item.id}>{item.title} · {item.status}</option>)}
    </select></label>
    <label>Тип зависимости<select name="dependencyType" defaultValue="BLOCKS">
      <option value="BLOCKS">Блокирует выполнение</option>
      <option value="RELATES_TO">Связана с задачей</option>
    </select></label>
    <div className="workspace-form-actions"><span>Только владелец; сервер проверяет цикл и область продукта.</span>
      <button disabled={busy}>Добавить зависимость</button>
    </div>
  </form>;
}

function EvidenceForm({work,busy,submit}:Controls & {work:WorkItem}){
  const [machine,setMachine]=useState(false);
  return <form className="workspace-form" data-testid="evidence-form" onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    void submit("/api/v1/work-items/"+work.id+"/evidence",{
      evidenceType:data.get("evidenceType"),
      provenanceType:machine?"MACHINE_VERIFIED":"MANUAL_ASSERTION",
      commandOrScenario:field(data,"commandOrScenario"),
      targetCommitSha:field(data,"targetCommitSha"),
      sourceUri:field(data,"sourceUri")||undefined,
      artifactSha256:field(data,"artifactSha256")||undefined,
      limitations:field(data,"limitations")?[field(data,"limitations")]:[],
      ...(machine?{
        toolName:field(data,"toolName"),toolVersion:field(data,"toolVersion")||undefined,
        environmentId:field(data,"environmentId"),exitCode:Number(data.get("exitCode"))
      }:{})
    },"Не удалось приложить доказательство. Обновите досье.","Доказательство добавлено.");
  }}>
    <h3>Доказательство · {work.title}</h3>
    <label>Тип проверки<select name="evidenceType">{options(evidenceTypes)}</select></label>
    <label>Сценарий и результат или команда<textarea name="commandOrScenario" required maxLength={4000}/></label>
    <label>SHA коммита<input name="targetCommitSha" required pattern="([a-fA-F0-9]{40}|[a-fA-F0-9]{64})" title="40 или 64 шестнадцатеричных символа" spellCheck={false}/></label>
    <label>Источник (HTTPS)<input name="sourceUri" type="url" pattern="https://.+" maxLength={2000}/></label>
    <label>SHA-256 артефакта<input name="artifactSha256" pattern="[a-fA-F0-9]{64}" spellCheck={false}/></label>
    <label>Ограничения<textarea name="limitations" maxLength={1000}/></label>
    <label className="dossier-check"><input type="checkbox" checked={machine} onChange={event=>setMachine(event.target.checked)}/>Результат автоматического запуска</label>
    {machine&&<>
      <label>Инструмент<input name="toolName" required maxLength={120}/></label>
      <label>Версия инструмента<input name="toolVersion" maxLength={80}/></label>
      <label>Окружение<input name="environmentId" required maxLength={200}/></label>
      <label>Код выхода<input type="number" step={1} name="exitCode" required/></label>
    </>}
    <div className="workspace-form-actions"><span>Запись нельзя изменить или удалить.</span>
      <button disabled={busy}>Добавить доказательство</button>
    </div>
  </form>;
}

function ReviewForm({work,records,busy,submit}:Controls & {work:WorkItem;records:Row[]}){
  const [chosen,setChosen]=useState<string[]>([]);
  const [verdict,setVerdict]=useState("ACCEPTED");
  const sha=records.find(r=>chosen.includes(r.id))?.target_commit_sha;
  const needsProof=verdict==="ACCEPTED"&&!sha;
  return <form className="workspace-form" data-testid="review-form" onSubmit={event=>{
    event.preventDefault();
    if(needsProof)return;
    const finding=field(new FormData(event.currentTarget),"findings");
    void submit("/api/v1/work-items/"+work.id+"/reviews",{
      verdict,findings:finding?[finding]:[],evidenceSnapshot:chosen,reviewedCommitSha:sha??null
    },"Проверьте статус задачи и версию доказательств. Обновите досье.","Проверка записана.");
  }}>
    <h3>Независимая проверка · {work.title}</h3>
    <label>Вердикт<select name="verdict" value={verdict} onChange={event=>setVerdict(event.target.value)}>{options(verdicts)}</select></label>
    <span>Выберите до 100 доказательств для одного коммита.</span>
    {records.map(r=><label className="dossier-check" key={r.id}>
      <input type="checkbox" name="evidenceSnapshot" value={r.id} checked={chosen.includes(r.id)}
        disabled={!r.target_commit_sha||Boolean(sha&&sha!==r.target_commit_sha)||(chosen.length>=100&&!chosen.includes(r.id))}
        onChange={event=>setChosen(event.target.checked?[...chosen,r.id]:chosen.filter(id=>id!==r.id))}/>
      <span>{r.command_or_scenario||r.evidence_type} · {r.target_commit_sha||"SHA отсутствует"} · {r.id.slice(0,8)}</span>
    </label>)}
    <label>Замечания<textarea name="findings" maxLength={4000}/></label>
    <div className="workspace-form-actions">
      <span>{needsProof?"Для положительного решения нужно доказательство с SHA.":"Проверка сохраняется в истории."}</span>
      <button disabled={busy||needsProof}>Записать проверку</button>
    </div>
  </form>;
}

function DecisionForm({works,busy,submit,productId,canAccept}:Controls & {works:WorkItem[];productId:string;canAccept:boolean}){
  return <form className="workspace-form" data-testid="decision-form" onSubmit={event=>{
    event.preventDefault();
    const data=new FormData(event.currentTarget);
    const work=works.find(w=>w.id===data.get("workItemId"));
    if(!work)return;
    void submit("/api/v1/requests/"+work.request_id+"/owner-decisions?productId="+encodeURIComponent(productId),{
      workItemId:work.id,requirementVersionId:work.requirement_version_id,
      decisionType:data.get("decisionType"),rationale:field(data,"decisionRationale")
    },"Проверьте готовность всех задач к приёмке. Обновите досье.","Решение владельца записано.");
  }}>
    <h3>Приёмка запроса</h3>
    <label>Задача и версия<select name="workItemId">{works.map(w=>
      <option key={w.id} value={w.id}>{w.title} · {w.requirement_version_id.slice(0,8)}</option>)}</select></label>
    <label>Решение<select name="decisionType">{Object.entries(decisions)
      .filter(([id])=>id!=="APPROVE_SCOPE"&&(canAccept||!id.startsWith("ACCEPT")))
      .map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {!canAccept&&<small>Для приёмки нужны завершённые задачи с исполнителями, отличными от владельца.</small>}
    <label>Причина решения<textarea name="decisionRationale" required maxLength={10000}/></label>
    <div className="workspace-form-actions"><span>После записи отдельно измените статус запроса.</span>
      <button disabled={busy}>Записать решение</button>
    </div>
  </form>;
}


async function readRecords(url:string):Promise<Result>{
  try{
    const response=await fetchAll(url);
    if(response.status===401)return {state:"expired"};
    if(response.status===403)return {state:"denied"};
    if(!response.ok)return {state:"failed"};
    const items=(await response.json())?.data?.items;
    return Array.isArray(items)?{state:"ok",items}:{state:"failed"};
  }catch{return {state:"failed"};}
}

const sections={
  dependencies:["Зависимости","Зависимости не зарегистрированы."],
  evidence:["Доказательства","Доказательства не приложены."],
  reviews:["Независимая проверка","Решения проверяющего отсутствуют."],
  "owner-decisions":["Решения владельца","Решения владельца не зарегистрированы."]
};
type Path=keyof typeof sections;
type Context=Controls & {
  works:WorkItem[];request:{id:string;product_id:string;status:string};role:string;userId:string;
};
function RecordDetails({row,works}:{row:Row;works:WorkItem[]}){
  const task=(id?:string)=>works.find(w=>w.id===id)?.title??id;
  return <section className="dossier-record">
    {row.dependency_type&&<p>{task(row.predecessor_id)} → {task(row.successor_id)} · {row.dependency_type}</p>}
    {row.work_item_id&&<strong>{task(row.work_item_id)}</strong>}
    {row.evidence_type&&<>
      <p>{evidenceTypes[row.evidence_type]} · {row.provenance_type==="MACHINE_VERIFIED"?"Автоматически":"Вручную"}</p>
      <p>{row.command_or_scenario}</p>
      {row.tool_name&&<p>{row.tool_name} {row.tool_version} · {row.environment_id} · код выхода {row.exit_code}</p>}
      {row.target_commit_sha&&<p>Коммит {row.target_commit_sha}</p>}
      {row.artifact_sha256&&<p>SHA-256 {row.artifact_sha256}</p>}
      {row.source_uri&&<p>{row.source_uri}</p>}
      {row.limitations?.length?<p>Ограничения · {row.limitations.join(" · ")}</p>:null}
    </>}
    {row.verdict&&<>
      <p>{verdicts[row.verdict]} · {row.reviewed_commit_sha}</p>
      {row.findings?.length?<p>{row.findings.join("\n")}</p>:null}
      {row.evidence_snapshot?.length?<p>Доказательства · {row.evidence_snapshot.map(id=>id.slice(0,8)).join(", ")}</p>:null}
    </>}
    {row.decision_type&&<>
      <strong>{decisions[row.decision_type]} · {row.requirement_version_id?.slice(0,8)}</strong>
      <p>{row.rationale}</p>
    </>}
    <small>№ {row.id.slice(0,8)} · {new Date(row.created_at).toLocaleString("ru-RU")} · {(row.actor_id??row.reviewer_id)?.slice(0,8)}</small>
  </section>;
}

export function Records({path,works,request,userId,role,busy,submit}:Context & {path:Path}){
  const [result,setResult]=useState<Result>();
  const [attempt,setAttempt]=useState(0);
  const owner=role==="owner";
  const [title,empty]=sections[path];
  useEffect(()=>{
    let active=true;
    async function load(){
      if(path==="owner-decisions"){
        const response:Result=owner
          ?await readRecords("/api/v1/requests/"+request.id+"/owner-decisions?productId="+encodeURIComponent(request.product_id))
          :{state:"denied"};
        if(active)setResult(response);
        return;
      }
      const rows=await Promise.all(works.map(w=>readRecords("/api/v1/work-items/"+w.id+"/"+path)));
      if(!active)return;
      // Only a complete set of responses can establish a total.
      if(rows.some(r=>r.state==="expired"))setResult({state:"expired"});
      else if(rows.some(r=>r.state==="denied"))setResult({state:"denied"});
      else if(rows.some(r=>r.state==="failed"))setResult({state:"failed"});
      else{
        const items=rows.flatMap(r=>r.state==="ok"?r.items:[]);
        setResult({state:"ok",items:Array.from(new Map(items.map(item=>[item.id,item])).values())});
      }
    }
    void load();
    return ()=>{active=false;};
  },[works,path,request,attempt,owner]);
  const independent=works.filter(w=>w.implementer_id&&w.implementer_id!==userId);
  return <>
    <article className="workspace-panel" aria-live="polite">
      <h2>{title}{result?.state==="ok" && " · "+result.items.length}</h2>
      {!result&&<small>Загрузка…</small>}
      {result?.state==="denied"&&<small>Нет доступа к данным раздела.</small>}
      {result?.state==="expired"&&<a href="/login">Сессия истекла. Войти снова</a>}
      {result?.state==="failed"&&<>
        <p role="alert">Не удалось загрузить данные раздела.</p>
        <button type="button" className="workspace-secondary" onClick={()=>{setResult(undefined);setAttempt(n=>n+1);}}>Повторить загрузку</button>
      </>}
      {result?.state==="ok"&&(result.items.length
        ?result.items.map(row=><RecordDetails key={row.id} row={row} works={works}/>)
        :<small>{empty}</small>)}
      {result?.state==="ok"&&path==="dependencies"&&owner&&works.length>1&&works.map(work=>
        <DependencyForm key={work.id} work={work} works={works} busy={busy} submit={submit}/>
      )}
    </article>
    {result?.state==="ok"&&path==="evidence"&&works.map(work=>{
      const assigned=role==="implementer"&&userId===work.assignee_id;
      const reviewer=owner||role==="reviewer";
      return <div key={work.id} className="dossier-task-actions">
        {(reviewer||assigned)&&["IN_PROGRESS","REVIEW"].includes(work.status)&&
          <EvidenceForm work={work} busy={busy} submit={submit}/>}
        {reviewer&&work.status==="REVIEW"&&independent.includes(work)&&
          <ReviewForm work={work} records={result.items.filter(r=>r.work_item_id===work.id)} busy={busy} submit={submit}/>}
      </div>;
    })}
    {result?.state==="ok"&&path==="owner-decisions"&&owner&&request.status==="OWNER_ACCEPTANCE"&&independent.length>0&&
      <DecisionForm works={independent} productId={request.product_id} busy={busy} submit={submit}
        canAccept={independent.length===works.length&&works.every(w=>w.status==="DONE")}/>}
  </>;
}
