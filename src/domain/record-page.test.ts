import {afterEach,expect,it,vi} from "vitest";
import {recordPage,readCursor} from "./record-page";
import {fetchAll} from "../app/fetch-all";

afterEach(()=>vi.unstubAllGlobals());

it("preserves microseconds and hides internal ordering keys",()=>{
 const id="00000000-0000-4000-8000-000000000001";
 const time="2027-01-02 01:02:03.123456+00";
 const page=recordPage([{id,page_time:time},{id:"other"}],1);
 expect(page.items).toEqual([{id}]);
 const url="https://example.test/?cursor=";
 expect(readCursor(url+page.nextCursor)).toEqual({id,time});
 expect(readCursor(url+"bad")).toBe(false);
 expect(recordPage([],10).nextCursor).toBeNull();
});
it.each([200,403,503])("continues in scope and propagates second page status %s",async(status)=>{
 vi.stubGlobal("window",{location:{origin:"https://example.test"}});
 const query=vi.fn().mockResolvedValueOnce(Response.json({data:{items:[1],nextCursor:"next"}}))
   .mockResolvedValueOnce(Response.json({data:{items:[2],nextCursor:null}},{status}));
 vi.stubGlobal("fetch",query);
 const result=await fetchAll("/list?productId=one");
 expect(query.mock.calls[1][0]).toBe("https://example.test/list?productId=one&cursor=next");
 expect(result.status).toBe(status);
 if(status===200)expect((await result.json()).data.items).toEqual([1,2]);
});
