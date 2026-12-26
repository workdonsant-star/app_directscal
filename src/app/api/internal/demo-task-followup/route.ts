import { readFile } from "node:fs/promises";
import { demoTaskFollowupTestReceiptSchema } from "@/lib/data/demo/demo-task-followup-test";

export async function GET(request: Request) {
  const file = process.env.SYMBACH_TASK_FOLLOWUP_TEST_FILE;
  const local = ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname);
  if (process.env.NODE_ENV !== "development" || !local || !file) return new Response(null, { status: 404 });
  try {
    const receipt = demoTaskFollowupTestReceiptSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
    if (!receipt.success) return new Response(null, { status: 204 });
    return Response.json(receipt.data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 204 });
  }
}
