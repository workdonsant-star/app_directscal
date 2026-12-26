"use client";

import { useCallback, useState, type ChangeEvent, type ReactNode } from "react";
import { Building2 } from "lucide-react";

import { AvatarCropDialog } from "@/components/profile/avatar-crop-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { companyLogoSchema } from "@/lib/contracts/profile";
import { cn } from "@/lib/utils";

type ProfileImageFieldProps = {
  id: string;
  name: string;
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
  fallback?: ReactNode;
  kind?: "person" | "company";
  onProcessingChange?: (processing: boolean) => void;
};

const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

function readFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Leitura inválida"));
    });
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

export function ProfileImageField({ id, name, value, onChange, disabled, fallback, kind = "person", onProcessingChange }: ProfileImageFieldProps) {
  const company = kind === "company";
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const handleCropError = useCallback(() => {
    setSource(null);
    setError("Não foi possível processar esta imagem. Tente outro arquivo.");
  }, []);

  async function chooseImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    if (!acceptedTypes.has(file.type)) {
      setError("Selecione uma imagem em JPG, PNG ou WebP.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError("A imagem deve ter no máximo 15 MB.");
      return;
    }
    setReading(true);
    onProcessingChange?.(true);
    try {
      setSource(await readFile(file));
    } catch {
      handleCropError();
    } finally {
      setReading(false);
      onProcessingChange?.(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-3 border-b pb-5">
      {source && <AvatarCropDialog
        source={source}
        shape={company ? "square" : "circle"}
        onApply={(image) => {
          if (company && !companyLogoSchema.safeParse(image).success) {
            handleCropError();
            return;
          }
          setSource(null);
          setError(null);
          onChange(image);
        }}
        onCancel={() => setSource(null)}
        onError={handleCropError}
      />}
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className={cn("size-20", company && "rounded-lg after:rounded-lg")}>
            {value && <AvatarImage src={value} alt={company ? "Prévia do logo" : name} className={cn(company && "rounded-lg object-contain")} />}
            <AvatarFallback className={cn("text-lg", company && "rounded-lg")}>
              {company ? <Building2 aria-hidden="true" className="size-6" /> : fallback}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="text-sm font-medium">{company ? "Logo da empresa" : "Foto de perfil"}</p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
              {company ? "Envie uma imagem em JPG, PNG ou WebP de até 15 MB. O logo será ajustado, otimizado e salvo na empresa." : "Envie uma imagem em JPG, PNG ou WebP de até 15 MB. A foto será recortada, otimizada e salva no seu perfil."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <label htmlFor={id} className={cn("inline-flex h-8 cursor-pointer items-center justify-center rounded-[5px] bg-action-neutral px-3 text-sm font-medium transition-colors hover:bg-action-neutral-hover focus-within:ring-3 focus-within:ring-ring/50", (disabled || reading) && "pointer-events-none opacity-50")}>
            {reading ? "Processando" : company ? "Enviar logo" : "Enviar foto"}
            <Input id={id} type="file" accept="image/jpeg,image/png,image/webp" aria-label={company ? "Logo da empresa" : undefined} className="sr-only" onChange={chooseImage} disabled={disabled || reading} />
          </label>
          {company && value && <Button type="button" variant="ghost" disabled={disabled || reading} onClick={() => { setError(null); onChange(null); }}>Remover</Button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
