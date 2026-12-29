"use client";

import type { ReactNode, RefObject } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const filters = ["Tudo", "Conversas", "Ações"] as const;
export function ConversationFilters({ value, change, children }: {
  value: string;
  change: (value: string) => void;
  children: (filter: typeof filters[number]) => ReactNode;
}) {
  return (
    <Tabs value={value} onValueChange={value => change(String(value))} className="min-h-0 flex-1 gap-2">
      <TabsList variant="selector" aria-label="Filtrar histórico" className="max-[400px]:gap-4">
        {filters.map(item => <TabsTrigger value={item} key={item}>{item}</TabsTrigger>)}
      </TabsList>
      {filters.map(item => (
        <TabsContent key={item} value={item} className="rule-fade-t -mx-1 flex min-h-0 flex-1 flex-col overflow-hidden hidden:hidden">
          {children(item)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export function ConversationInput({ field, name, draft, saving, change, send }: {
  field: RefObject<HTMLTextAreaElement | null>;
  name: string;
  draft: string;
  saving: boolean;
  change: (value: string) => void;
  send: () => void;
}) {
  return (
    <div className="flex items-end gap-1 rounded-xl bg-input p-2 focus-within:ring-2 focus-within:ring-ring">
      <textarea ref={field} rows={1} maxLength={2000} readOnly={saving} aria-label={"Mensagem para " + name}
        placeholder="Escreva uma mensagem" value={draft} onChange={event => change(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (!saving && draft.trim()) send();
          }
        }}
        className="max-h-32 min-h-8 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-base leading-5 outline-none [field-sizing:content] placeholder:text-muted-foreground md:text-sm"
      />
      <Button type="submit" size="icon" variant={draft.trim() ? "default" : "secondary"}
        disabled={!draft.trim() || saving} aria-label="Enviar mensagem">
        <ArrowUp aria-hidden />
      </Button>
    </div>
  );
}
