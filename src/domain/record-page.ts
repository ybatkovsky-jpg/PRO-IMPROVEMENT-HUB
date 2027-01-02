type Cursor = {time:string; id:string};

// Preserve all six fractional digits from PostgreSQL, including ties within one millisecond.
export function readCursor(url:string):Cursor|null|false {
  const token=new URL(url).searchParams.get("cursor");
  if(token===null)return null;
  if(!/^[A-Za-z0-9_-]{16,256}$/.test(token))return false;
  try {
    const {time,id}=JSON.parse(Buffer.from(token,"base64url").toString("utf8"));
    if(typeof id!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))return false;
    if(typeof time!=="string" || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,6})?[+-]\d\d(?::\d\d)?$/.test(time) ||
       !Number.isFinite(Date.parse(time)))return false;
    return {time,id};
  }catch{return false;}
}

export function recordPage(rows:ReadonlyArray<Record<string,unknown>>,size:number){
  const last=rows[size-1];
  const nextCursor=rows.length>size
    ? Buffer.from(JSON.stringify({time:last.page_time,id:last.id})).toString("base64url")
    : null;
  const items=rows.slice(0,size).map(row=>{
    const item={...row};
    delete item.page_time;
    return item;
  });
  return {items,nextCursor};
}
