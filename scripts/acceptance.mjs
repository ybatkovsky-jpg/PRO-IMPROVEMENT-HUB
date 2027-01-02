import assert from "node:assert/strict";
import {createLinkedRequest} from "./intake-test.mjs";

const button=(page,name)=>page.getByRole("button",{name,exact:true});
const field=(page,name)=>page.locator('[name="'+name+'"]');
const step=async(page,name)=>{
  const response=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/transition"));
  const navigation=page.waitForNavigation({waitUntil:"domcontentloaded"});
  await button(page,name).click();
  assert.equal((await response).status(),200,name);
  await navigation;
};
async function fits(page){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Mobile overflow on "+new URL(page.url()).pathname);
}

export async function acceptance(pages,origin,productId,implementerLogin){
  const {owner,analyst,implementer,reviewer,contributor}=pages;
  for(const page of Object.values(pages))page.setDefaultTimeout(25000);
  const requestId=await createLinkedRequest(owner,origin,productId);
  const url=origin+"/requests/"+requestId;
  const open=async page=>{
    await page.goto(url);
    await page.locator(".workspace-hero").waitFor();
    await page.getByRole("heading",{name:/^Доказательства ·/}).waitFor();
  };
  await step(owner,"TRIAGE");
  await step(owner,"ANALYSIS");
  await contributor.setViewportSize({width:360,height:780});
  await open(contributor);
  await fits(contributor);
  assert.equal(await field(contributor,"rationale").count(),0);
  assert.equal(await button(contributor,"READY_FOR_SPECIFICATION").count(),0);
  await open(analyst);
  for(const name of ["rationale","scopeIn","scopeOut","scenario","expectedResult","verificationMethod"]){
    await field(analyst,name).fill("Проверка рабочего цикла · "+name);
  }
  await button(analyst,"Сохранить версию требований").click();
  await analyst.getByText("Версия 1",{exact:false}).first().waitFor();
  assert.equal(await button(analyst,"Одобрить версию").count(),0);
  await open(owner);
  await step(owner,"READY_FOR_SPECIFICATION");
  await step(owner,"OWNER_REVIEW");
  await button(owner,"Одобрить версию").click();
  await owner.getByText("Версия требований одобрена сервером.").waitFor();
  await open(owner);
  await button(owner,"Одобрить версию").click();
  await owner.getByRole("alert").filter({hasText:/уже одобрена/}).waitFor();
  await open(owner);
  await step(owner,"APPROVED");
  await owner.getByLabel("Версия требований").selectOption({index:1});
  await owner.getByLabel("Исполнитель",{exact:true}).selectOption({label:implementerLogin});
  await owner.getByLabel("Название задачи").fill("Приёмка на телефоне");
  await owner.getByLabel("Описание").fill("Проверка сохранения доказательства и независимого решения");
  await button(owner,"Создать задачу").click();
  await step(owner,"READY");
  await button(owner,"IN_PROGRESS").waitFor();
  await implementer.setViewportSize({width:390,height:844});
  await open(implementer);
  await step(implementer,"IN_PROGRESS");
  await button(owner,"IN_PROGRESS").click();
  await owner.getByRole("alert").filter({hasText:/Обновите досье/}).waitFor();
  await button(owner,"Обновить досье").click();
  await button(owner,"REVIEW").waitFor();
  await field(implementer,"commandOrScenario").fill("Синтетический сценарий приёмки");
  await field(implementer,"targetCommitSha").fill("a".repeat(40));
  await fits(implementer);
  await implementer.context().setOffline(true);
  try{
    await button(implementer,"Добавить доказательство").click();
    await implementer.getByRole("alert").filter({hasText:/соединения|Связь/}).waitFor();
  }finally{await implementer.context().setOffline(false);}
  await button(implementer,"Добавить доказательство").click();
  await implementer.getByRole("heading",{name:"Доказательства · 1"}).waitFor();
  await step(implementer,"REVIEW");
  await implementer.getByRole("heading",{name:"Доказательства · 1"}).waitFor();
  assert.equal(await implementer.getByTestId("review-form").count(),0);
  await reviewer.setViewportSize({width:360,height:800});
  await open(reviewer);
  await field(reviewer,"evidenceSnapshot").check();
  await fits(reviewer);
  assert.equal(await button(reviewer,"DONE").count(),0);
  await button(reviewer,"Записать проверку").click();
  await reviewer.getByRole("heading",{name:"Независимая проверка · 1"}).waitFor();
  await step(implementer,"DONE");
  await open(owner);
  for(const name of ["PLANNED","IMPLEMENTING","TECHNICAL_VERIFICATION","INDEPENDENT_REVIEW","OWNER_ACCEPTANCE"])await step(owner,name);
  await open(reviewer);
  assert.equal(await reviewer.getByTestId("decision-form").count(),0);
  await field(owner,"decisionRationale").fill("Выполнение и независимая проверка подтверждены.");
  await button(owner,"Записать решение").click();
  await owner.getByRole("heading",{name:"Решения владельца · 1"}).waitFor();
  await step(owner,"ACCEPTED");
  await owner.locator(".workspace-hero").getByText("Принят",{exact:true}).waitFor();
  await contributor.goto(origin+"/audit?productId="+productId);
  await contributor.getByRole("alert").filter({hasText:/Журнал доступен/}).waitFor();
  await contributor.context().clearCookies();
  await contributor.goto(url);
  await contributor.waitForURL("**/login");
  console.log("SP-03C linked feedback through ACCEPTED, five roles, mobile, conflicts, offline and expired session PASS");
  return requestId;
}
