import type { NextRequest } from "next/server";
import { localMetaResult, metaBoardQuery } from "@/lib/contracts/meta-ads";
import { readMetaAccounts, readMetaAds } from "@/lib/integrations/meta-ads";
import { metaCookie, metaOwner, openMeta } from "@/lib/integrations/meta-session";

const headers = { "Cache-Control":"private, no-store", "Cross-Origin-Resource-Policy":"same-origin" };
const failure = (status:number) => new Response(null,{headers,status});

export async function GET(request:NextRequest) {
  try {
    const owner = await metaOwner();
    if (!owner) return failure(403);
    const params = request.nextUrl.searchParams;
    const query = metaBoardQuery.safeParse(Object.fromEntries(params));
    if (!query.success || params.getAll("conta").length>1) return failure(400);
    const token = await openMeta(owner,metaCookie,request.cookies.get(metaCookie)?.value);
    if (!token) return failure(409);
    const accounts = await readMetaAccounts(token);
    const {conta} = query.data;
    const selected = conta ? accounts.find(item=>item.account_id===conta) : accounts.length===1 ? accounts[0] : undefined;
    if (conta && !selected) return failure(403);
    const rows = selected ? await readMetaAds(token,selected,true) : [];
    return Response.json(localMetaResult.parse({accounts,selected:selected?.account_id??null,rows}),{headers});
  } catch {
    return failure(502);
  }
}
