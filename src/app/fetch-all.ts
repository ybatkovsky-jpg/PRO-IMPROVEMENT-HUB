export async function fetchAll(url:string,options:RequestInit={}):Promise<Response>{
  const init={...options,cache:"no-store" as const};
  const first=await fetch(url,init);
  if(!first.ok)return first;
  const body=await first.clone().json();
  const data=body.data;
  if(!data?.nextCursor)return first;
  const seen=new Set<string>();
  const next=new URL(url,window.location.origin);
  while(data.nextCursor){
    if(typeof data.nextCursor!=="string" || seen.has(data.nextCursor))throw Error("Некорректная страница списка.");
    seen.add(data.nextCursor);
    next.searchParams.set("cursor",data.nextCursor);
    const response=await fetch(next.href,init);
    if(!response.ok)return response;
    const page=(await response.json()).data;
    if(!Array.isArray(page?.items))throw Error("Не удалось прочитать список.");
    data.items.push(...page.items);
    data.nextCursor=page.nextCursor;
  }
  return Response.json(body);
}
