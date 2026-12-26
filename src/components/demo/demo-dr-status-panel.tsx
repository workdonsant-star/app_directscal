"use client";

import { BoardStatusPanel } from "@/components/board-status-panel";
import { useDemoDrBoardScope } from "./demo-dr-board-settings";
import {
  DemoDrStatusColorOptions, DemoDrStatusPill, restoreDemoDrStatus,
  useDemoDrStatuses,
} from "./demo-dr-statuses";

export function DemoDrStatusPanel({ colorColumns, onColorColumnsChange, onBack }: {
  colorColumns: boolean;
  onColorColumnsChange: (value: boolean) => void;
  onBack: () => void;
}) {
  const scope = useDemoDrBoardScope();
  const statuses = useDemoDrStatuses();
  return <BoardStatusPanel available={statuses.available} deleted={statuses.all.filter(status => status.deleted)}
    colorColumns={colorColumns} onColorColumnsChange={onColorColumnsChange} onBack={onBack}
    move={statuses.move} toggle={status => statuses.display(status.id, { hidden: !status.hidden })}
    restore={status => restoreDemoDrStatus(scope, status.id)}
    pill={(status, className) => <DemoDrStatusPill name={status.name} color={status.color} className={className} />}
    colors={status => <DemoDrStatusColorOptions status={status} />} />;
}
