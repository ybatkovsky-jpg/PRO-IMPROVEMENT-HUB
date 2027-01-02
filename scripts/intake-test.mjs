import assert from "node:assert/strict";

export async function createLinkedRequest(page,origin,productId){
  const run=crypto.randomUUID().slice(0,8);
  const observation="SP-03C Проверка связи замечания с запросом "+run;
  const title="SP-03C Связанный запрос "+run;
  await page.goto(origin+"/feedback?productId="+productId);
  await page.getByLabel("Исходный текст").fill(observation);
  await page.getByRole("button",{name:"Сохранить замечание"}).click();
  await page.locator("article").filter({hasText:observation}).getByRole("link",{name:"Связать с запросом",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/requests"&&url.searchParams.has("feedbackId"));
  await page.locator("article").getByText(observation,{exact:true}).waitFor();
  const feedbackId=new URL(page.url()).searchParams.get("feedbackId");
  assert.ok(feedbackId);
  await page.getByLabel("Название",{exact:true}).fill(title);
  await page.getByLabel("Ожидаемый результат").fill("Один черновик с одной ссылкой на замечание");
  const url=origin+"/api/v1/feedback/"+feedbackId+"/links";
  let first;
  await page.route(url,async route=>{
    const response=await route.fetch();
    first={status:response.status(),key:route.request().headers()["idempotency-key"],body:await response.json()};
    await route.abort("failed");
  },{times:1});
  await page.getByRole("button",{name:"Создать и связать"}).click();
  await page.getByRole("alert").filter({hasText:"Ответ не получен"}).waitFor();
  assert.equal(first.status,201);
  const [replay]=await Promise.all([
    page.waitForResponse(url),
    page.getByRole("button",{name:"Повторить привязку"}).click()
  ]);
  assert.equal(replay.status(),201);
  assert.ok(first.key);
  assert.equal(replay.request().headers()["idempotency-key"],first.key);
  assert.equal((await replay.json()).data.link.id,first.body.data.link.id);
  const requestId=first.body.data.link.request_id;
  const link=page.getByRole("link",{name:"Основание · "+title,exact:true});
  await link.waitFor();
  const [conflict]=await Promise.all([
    page.waitForResponse(url),
    page.getByRole("button",{name:"Связать с запросом",exact:true}).click()
  ]);
  assert.equal(conflict.status(),409);
  await page.getByRole("alert").filter({hasText:"Конфликт связи"}).waitFor();
  const detail=await page.request.get(origin+"/api/v1/feedback/"+feedbackId);
  assert.equal((await detail.json()).data.links.length,1);
  assert.equal(await page.locator(".workspace-request-row").filter({hasText:title}).count(),1);
  assert.equal(await link.getAttribute("href"),"/requests/"+requestId);
  await Promise.all([
    page.waitForURL(url=>url.pathname==="/requests/"+requestId),
    link.click()
  ]);
  await page.getByRole("heading",{name:title,exact:true}).waitFor();
  assert.equal(new URL(page.url()).pathname,"/requests/"+requestId);
  console.log("SP-03C linked draft, lost response, replay and duplicate conflict PASS");
  return requestId;
}
