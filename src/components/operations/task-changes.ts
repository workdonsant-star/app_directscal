import type { WorkItem } from "@/lib/contracts/mappers";
import { workCommandsSchema, workReceiptsSchema } from "@/lib/contracts/work-items";
import type { PipelineWorkspace, StageColor } from "@/lib/contracts/work-pipelines";
import { videoSource } from "./ad-views";
import { readyAd } from "./controls";
import { previewProperties } from "./properties";

type Data = PipelineWorkspace & { rows: WorkItem[] };

// editOption atualiza a definição compartilhada, sem alterar as versões das tarefas.
export function previewOptionColor(pipelines: PipelineWorkspace["pipelines"], fieldId: string, option: string, color: StageColor) {
  return pipelines.map(board => {
    const field = board.properties.find(entry => entry.id === fieldId);
    if (!field?.options.includes(option)) return board;
    const colors = [...(field.colors ?? []).filter(entry => entry.option !== option), { option, color }];
    return {
      ...board,
      version: board.version + 1,
      properties: board.properties.map(entry => entry === field ? { ...entry, colors } : entry),
    };
  });
}

export function previewChanges(data: Data, commands: object[]) {
  const parsed = workCommandsSchema.safeParse(commands);
  if (!parsed.success || parsed.data.some(cmd => cmd.action === "create" || cmd.action === "send" ||
      cmd.action === "return" || cmd.action === "link" || cmd.action === "unlink")) return;
  const edits = new Map(parsed.data.flatMap(cmd => cmd.action === "create" ? [] : [[cmd.id, cmd] as const]));
  // O detalhe pode ter uma versão mais recente que a lista. Nesse caso releia após gravar.
  const current = data.rows.filter(row => {
    const cmd = edits.get(row.id);
    return cmd && cmd.pipelineId === row.pipelineId && cmd.version === row.version;
  });
  if (current.length !== edits.size) return;
  const boards = new Map(data.pipelines.map(board => [board.id, board]));
  const properties = new Map<string, WorkItem["properties"]>();
  const removed = new Set<string>();
  let refresh = false;
  let pipelines = data.pipelines;
  let rows = data.rows;

  const first = parsed.data[0];
  if (first.action === "duplicate") {
    const [source] = current;
    const id = crypto.randomUUID();
    const copies = rows.filter(row => row.id === source.id || row.parentId === source.id).map(row => ({
      ...row, id: row === source ? id : crypto.randomUUID(), version: 0, transfer: null, adStatus: null,
      parentId: row === source ? row.parentId : id, archived: row === source ? false : row.archived,
      title: row === source ? Array.from(row.title).slice(0, 192).join("").trimEnd() + " (cópia)" : row.title,
    }));
    return { next: { ...data, rows: [...rows, ...copies] }, refresh: true };
  }
  if (first.action === "position") {
    if (!rows.some(row => row.id === first.targetId && row.pipelineId === first.pipelineId)) return;
    pipelines = pipelines.map(board => {
      if (board.id !== first.pipelineId) return board;
      const previous = board.taskOrders?.[first.tabId] ?? [];
      const rank = new Map(previous.map((id, index) => [id, index]));
      const order = rows.filter(row => row.pipelineId === board.id && row.id !== first.id)
        .map(row => row.id).sort((a,b) => (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size));
      order.splice(order.indexOf(first.targetId) + Number(first.side === "after"), 0, first.id);
      return { ...board, taskOrders: { ...board.taskOrders, [first.tabId]: order } };
    });
  }
  rows = rows.map(row => {
    const cmd = edits.get(row.id);
    const board = boards.get(row.pipelineId);
    if (!board) return row;
    if (cmd?.action === "delete" || (row.parentId && edits.get(row.parentId)?.action === "delete")) {
      // delete_work_tree preserva peças entregues, exceto as selecionadas explicitamente.
      if (!cmd && videoSource(row, board) && readyAd(row, board)) {
        refresh = true;
        return { ...row, parentId: null };
      }
      if (row.transfer || row.taskType === "creative_batch") refresh = true;
      removed.add(row.id);
      return row;
    }
    if (!cmd) return row;
    if (cmd.action === "archive" || cmd.action === "restore") {
      if (row.kind !== "task" || (cmd.action === "restore" && row.parentId && row.taskType === "creative")) refresh = true;
      return { ...row, archived: cmd.action === "archive" };
    }
    if (cmd.action === "update") {
      if (cmd.properties) properties.set(row.id, cmd.properties);
      const completionChanged = cmd.stageId !== row.stageId && board.stages.some(stage =>
        stage.completed && (stage.id === cmd.stageId || stage.id === row.stageId));
      if (completionChanged || row.transfer || row.taskType === "creative_batch" ||
          row.taskType === "creative" || cmd.kind !== "task" || row.taskType !== cmd.taskType) refresh = true;
      return { ...row, stageId: cmd.stageId, title: cmd.title, description: cmd.description,
        assigneeId: cmd.assigneeId, priority: cmd.priority, deadline: cmd.deadline,
        schedule: cmd.schedule === undefined ? row.schedule : cmd.schedule,
        offerId: cmd.kind === "task" ? cmd.offerId : row.offerId,
        productId: cmd.kind === "offer" ? cmd.productId : row.productId };
    }
    if (cmd.action === "position") {
      // Na mesma coluna muda apenas a ordem pessoal. Outra etapa pode gerar efeitos derivados.
      if (cmd.stageId === row.stageId) return row;
      refresh = true;
      return { ...row, stageId: cmd.stageId };
    }
    refresh = true;
    if (cmd.action === "adStatus") return videoSource(row, board) ? { ...row, adStatus: cmd.status }
      : { ...row, stageId: board.stages.find(stage => stage.title === cmd.status)?.id ?? row.stageId };
    return row;
  });
  if (properties.size) {
    const board = boards.get(first.pipelineId);
    if (board) rows = previewProperties(rows, board, data.creativeOverrides, properties);
  }
  if (removed.size) {
    rows = rows.filter(row => !removed.has(row.id)).map(row => {
      if (row.creativeBrief?.sourceId && removed.has(row.creativeBrief.sourceId)) refresh = true;
      if (!row.relatedTaskIds.some(id => removed.has(id))) return row;
      return { ...row, relatedTaskIds: row.relatedTaskIds.filter(id => !removed.has(id)) };
    });
  }
  const fieldFiles = removed.size ? data.fieldFiles?.filter(file => !removed.has(file.itemId)) : data.fieldFiles;
  const next = { ...data, pipelines, fieldFiles, rows };
  function confirm(result: unknown) {
    const receipts = workReceiptsSchema.safeParse(result);
    if (!receipts.success || receipts.data.length !== edits.size) return;
    const versions = new Map(receipts.data.map(receipt => [receipt.id, receipt.version]));
    if (versions.size !== edits.size) return;
    for (const [id, cmd] of edits) {
      const version = versions.get(id);
      if (cmd.action === "position" ? !version || version < cmd.version || (!refresh && version !== cmd.version) :
          version !== cmd.version + Number(cmd.action !== "delete")) return;
    }
    return { ...next, rows: rows.map(row => versions.has(row.id) ? { ...row, version: versions.get(row.id)! } : row) };
  }
  // A versão prevista encadeia edições locais. Antes de enviar, valide os
  // comandos novamente contra os dados confirmados pelo servidor.
  function project() {
    return { ...next, rows: rows.map(row => {
      const cmd = edits.get(row.id);
      if (!cmd || (cmd.action === "position" && !refresh)) return row;
      return { ...row, version: row.version + 1 };
    }) };
  }
  return { next, refresh, confirm, project };
}

export function projectTasks(data: Data, commands: object[]) {
  return previewChanges(data, commands)?.project?.();
}

export class TaskWrites {
  private tail = Promise.resolve();
  private generation = 0;

  constructor(private snapshot?: Data) {}

  read() {
    return this.snapshot;
  }

  replace(data: Data | undefined) {
    this.snapshot = data;
    if (!data) this.invalidate();
  }

  invalidate() {
    this.generation++;
  }

  enqueue<T>(write: () => Promise<T>) {
    const generation = this.generation;
    const result = this.tail.then(() => {
      if (generation !== this.generation) throw new Error("A esteira mudou. Confira os dados antes de editar.");
      return write();
    });
    this.tail = result.then(() => {}, () => {});
    return result;
  }
}
