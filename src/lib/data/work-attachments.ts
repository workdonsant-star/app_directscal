import "server-only";
import { z } from "zod";
import { fieldWrite, type FieldWrite, attachmentDownload, attachmentFormat, attachmentLimit, attachmentList, attachmentName } from "@/lib/contracts/work-attachments";
import { checkWorkError, type getWorkContext, WorkError } from "@/lib/data/work-pipelines";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

type Context = Awaited<ReturnType<typeof getWorkContext>>;
type Upload = { filename:string; mediaType:string; bytes:string };
type Input = { action: "list";fieldId?:string } | { action: "download" | "remove"; id: string;fieldId?:string }
  | ({ action: "upload" } & Upload)
  | ({ action:"writeField"; fieldId:string; files:Upload[] } & FieldWrite);

function matchesFormat(bytes: Buffer, name: string, type: string) {
  const extension = name.split(".").pop()?.toLowerCase();
  const starts = (signature: string) => bytes.subarray(0, signature.length).toString("latin1") === signature;
  switch (type) {
    case "application/pdf":
      return extension === "pdf" && starts("%PDF-") && bytes.subarray(-1024).includes("%%EOF");
    case "image/png":
      return extension === "png" && starts("\x89PNG\r\n\x1a\n") && bytes.subarray(12, 16).toString() === "IHDR" &&
        bytes.subarray(-8, -4).toString() === "IEND";
    case "image/jpeg":
      return (extension === "jpg" || extension === "jpeg") && starts("\xff\xd8\xff") &&
        bytes.subarray(-2).toString("hex") === "ffd9";
    case "image/webp":
      return extension === "webp" && starts("RIFF") && bytes.length > 16 &&
        bytes.subarray(8, 12).toString() === "WEBP" && bytes.readUInt32LE(4) === bytes.length - 8;
    case "text/plain":
      if (extension !== "txt" || bytes.includes(0)) return false;
      try { return !!new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim(); }
      catch { return false; }
    default: return false;
  }
}

export async function readAttachmentBody(request: Request): Promise<Input> {
  const media = attachmentFormat.safeParse(request.headers.get("content-type")?.split(";")[0].trim());
  const encoded = request.headers.get("x-file-name");
  if (!encoded || !media.success) throw new WorkError(415, "Informe um arquivo PDF, PNG, JPEG, WebP ou TXT.");
  let raw: string;
  try { raw = decodeURIComponent(encoded); }
  catch { throw new WorkError(400, "Nome de arquivo inválido."); }
  const name = attachmentName.safeParse(raw);
  if (!name.success || !name.data.includes(".")) throw new WorkError(400, "Nome de arquivo inválido.");
  const tooLarge = new WorkError(413, "O arquivo deve ter até 4 MiB.");
  if (Number(request.headers.get("content-length")) > attachmentLimit) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) throw new WorkError(400, "Arquivo vazio.");
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > attachmentLimit) {
        await reader.cancel();
        throw tooLarge;
      }
      parts.push(value);
    }
  } finally { reader.releaseLock(); }
  if (!size) throw new WorkError(400, "Arquivo vazio.");
  const bytes = Buffer.concat(parts, size);
  if (!matchesFormat(bytes, name.data, media.data)) throw new WorkError(415, "O conteúdo não corresponde ao formato informado.");
  return { action: "upload", filename: name.data, mediaType: media.data, bytes: bytes.toString("base64") };
}

export async function readFieldFiles(request:Request,itemId:string,fieldId:string):Promise<Input> {
  const contentType=request.headers.get("content-type") ?? "";
  if(request.headers.get("x-symbach-field")!=="1" || !/^multipart\/form-data;/i.test(contentType))
    throw new WorkError(415,"Envie os arquivos pelo seletor da tarefa.");
  if(!request.body) throw new WorkError(400,"Informe o campo e as tarefas.");
  const limit=attachmentLimit*10;
  const maxBody=limit+256*1024;
  const tooLarge=new WorkError(413,"Limite de 40 MiB no total das cópias do lote.");
  if(Number(request.headers.get("content-length"))>maxBody) throw tooLarge;
  let size=0;
  const bounded=request.body.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(chunk,controller){
      size+=chunk.byteLength;
      if(size>maxBody) throw tooLarge;
      controller.enqueue(chunk);
    },
  }));
  const invalid=new WorkError(400,"Revise as tarefas, o campo e os arquivos.");
  const form=await new Response(bounded,{headers:{"Content-Type":contentType}}).formData().catch(()=>{
    throw size>maxBody ? tooLarge : invalid;
  });
  if(form.getAll("batch").length!==1 || [...form.keys()].some(key=>key!=="batch"&&key!=="files")) throw invalid;
  let raw:unknown;
  try { raw=JSON.parse(String(form.get("batch"))); } catch { throw invalid; }
  const batch=fieldWrite.safeParse(raw);
  if(!batch.success||batch.data.targets[0].id!==itemId) throw invalid;
  const parts=form.getAll("files");
  if(parts.length>10||(!parts.length && batch.data.mode==="append")) throw invalid;
  const files:Upload[]=[];
  let total=0;
  for(const part of parts) {
    if(typeof part==="string") throw invalid;
    total+=part.size*batch.data.targets.length;
    if(total>limit) throw tooLarge;
    const parsed=await readAttachmentBody(new Request(request.url,{method:"POST",body:part,
      headers:{"Content-Type":part.type,"X-File-Name":encodeURIComponent(part.name)}}));
    if(parsed.action!=="upload") throw invalid;
    files.push({filename:parsed.filename,mediaType:parsed.mediaType,bytes:parsed.bytes});
  }
  return {action:"writeField",fieldId,...batch.data,files};
}

export async function workFiles(context: Context, itemId: string, input: Input) {
  const { data, error } = await createSupabaseAdminClient().schema("app_private")
    .rpc("work_files", { ...context, p_item: itemId, p_input: input });
  checkWorkError(error);
  if (input.action === "download") return attachmentDownload.parse(data);
  if (input.action === "remove") return z.strictObject({ id: z.uuid() }).parse(data);
  return attachmentList.parse(data);
}
