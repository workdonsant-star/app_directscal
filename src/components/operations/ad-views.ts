import { adColumns as metrics } from "@/lib/ad-performance";
import type { WorkItem } from "@/lib/contracts/mappers";
import type { PipelineWorkspace } from "@/lib/contracts/work-pipelines";
import { editCommand, readyAd, type Pipeline } from "./controls";
import { trafficStages } from "./stages";

export const adColumns = { stage:"Status", ...Object.fromEntries(metrics.map(m=>[m.id,m.label])), assignee:"Responsável", offer:"Oferta", url:"URL", arrival:"Data de chegada", priority:"Prioridade" };

export function videoSource(row: WorkItem, source: Pipeline) {
  return row.transfer?.side === "video" || source.title.localeCompare("Vídeo","pt-BR",{sensitivity:"base"})===0;
}

export function adWorkspace(data: PipelineWorkspace & {rows:WorkItem[]}) {
  const byId = new Map(data.pipelines.map(source=>[source.id,source]));
  const sourceIds = new Set(data.rows.filter(row=>row.transfer?.side==="video").map(row=>row.pipelineId));
  const sources = data.pipelines.filter(source=>sourceIds.has(source.id) ||
    ["Vídeo","Tráfego"].some(name=>source.title.localeCompare(name,"pt-BR",{sensitivity:"base"})===0));
  // Identidades estáveis para filtros pessoais. Só os IDs da origem chegam à escrita de tarefas.
  const stages: Pipeline["stages"] = trafficStages.map((title,index)=>({
    title, id:"00000000-0000-4000-8000-00000000000"+(index+1), completed:title==="Validado",
  }));
  for (const source of sources) {
    if (source.title.localeCompare("Tráfego","pt-BR",{sensitivity:"base"})!==0) continue;
    for (const stage of source.stages) if (!stages.some(s=>s.title===stage.title)) stages.push(stage);
  }
  const fields = new Map(sources.flatMap(source=>source.properties.map(field=>[field.id,{source,field}] as const)));
  const titles = new Map<string,number>();
  for (const {field} of fields.values()) titles.set(field.title,(titles.get(field.title)??0)+1);
  const board: Pipeline = {
    id:"", title:"Ads prontos", role:data.owner?"owner":"member", stages,
    version:data.adView?.version??0, preferences:data.adView?.preferences??{},
    participants:Object.assign({},...sources.map(source=>source.participants)),
    properties:Array.from(fields.values(),({field,source})=>titles.get(field.title)===1 ? field :
      {...field,title:field.title+" · "+source.title}),
  };
  const statuses = new Map<string,string>();
  for (const row of data.rows) {
    const source = byId.get(row.pipelineId);
    if (!source || !readyAd(row,source)) continue;
    const title = videoSource(row,source) ? row.adStatus??trafficStages[0] : source.stages.find(s=>s.id===row.stageId)?.title;
    const stage = stages.find(s=>s.title===title);
    if (stage) statuses.set(row.id,stage.id);
  }
  function status(row:WorkItem) { return statuses.get(row.id)??""; }
  function arrival(row:WorkItem) { return videoSource(row,byId.get(row.pipelineId)!) ? row.completedAt : row.createdAt; }
  function move(row:WorkItem,id:string) {
    const source = byId.get(row.pipelineId);
    const title = stages.find(s=>s.id===id)?.title;
    if (!title || !source || !status(row)) return;
    if (videoSource(row,source)) return trafficStages.includes(title) ?
      {action:"adStatus",id:row.id,pipelineId:source.id,version:row.version,status:title} : undefined;
    const matches = source.stages.filter(stage=>stage.title===title);
    if (matches.length===1) return {...editCommand(row),stageId:matches[0].id};
  }
  return {board,sources,status,arrival,move};
}
