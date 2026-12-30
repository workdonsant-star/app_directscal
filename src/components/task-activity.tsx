const entryDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function TaskActivity({ entries }: {
  entries: { id: string; author: string; text: string; createdAt: string }[];
}) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">Ainda não há atividade registrada.</p>;
  return (
    <ul className="space-y-3" aria-label="Registros da tarefa">
      {entries.map((entry) => (
        <li key={entry.id} className="text-sm wrap-anywhere">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium">{entry.author}</span>
            <time dateTime={entry.createdAt} className="text-xs text-muted-foreground">
              {entryDate.format(new Date(entry.createdAt))}
            </time>
          </div>
          <p className="mt-0.5 text-muted-foreground">{entry.text}</p>
        </li>
      ))}
    </ul>
  );
}
