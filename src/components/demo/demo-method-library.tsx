"use client";

import { MethodLibrary } from "@/components/admin/method-library";
import type { MethodCatalog, MethodCommand } from "@/lib/contracts/method-catalog";
import { changeDemoMethods } from "@/lib/data/demo/demo-methods";
import { canOpenDemoMethods, updateDemoPublication, useDemo } from "./demo-store";

async function save(command: MethodCommand) {
  let result: MethodCatalog | undefined;
  await updateDemoPublication(state => {
    if (!canOpenDemoMethods() || state.previewPersonId) throw new Error("Acesso restrito ao superadmin da demo.");
    result = changeDemoMethods(state.adminMethods, command);
    return { ...state, adminMethods: result };
  });
  if (!result) throw new Error("Não foi possível salvar o modelo.");
  return result;
}

export function DemoMethodLibrary() {
  const { state } = useDemo();
  return <MethodLibrary initial={state.adminMethods ?? { selected: null, items: [] }} saveDemo={save} />;
}
