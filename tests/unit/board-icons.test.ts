import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BoardIcon } from "@/components/board-icon";
import { matchingTemplate } from "@/components/operations/navigation";
import { boardIconNames } from "@/lib/asset-navigation-icons";
import { pipelineCommandSchema } from "@/lib/contracts/work-pipelines";
import { demoDrBoardIdentity } from "@/lib/data/demo/demo-dr-operations";

function renderIcon(icon: string) {
  return renderToStaticMarkup(createElement(BoardIcon, { offer: { icon, color: "blue" } }));
}

it("usa o símbolo de texto para Copywriting no painel e na demo", () => {
  expect(matchingTemplate("Copywriting")?.icon).toBe("text-initial");
  expect(demoDrBoardIdentity("copywriting").icon).toBe("text-initial");
  expect(boardIconNames).toContain("text-initial");
  expect(boardIconNames).toContain("square-pen");
  expect(renderIcon("text-initial")).not.toBe(renderIcon("target"));
});

it.each(["pen-line", "edit-3", "pencil-line", "pen", "edit-2", "pencil"])(
  "omite %s do seletor e preserva a preferência anterior para a troca de ícone",
  (icon) => {
    expect(boardIconNames).not.toContain(icon);
    expect(renderIcon(icon)).toBe(renderIcon("text-initial"));
    const command = {
      action: "icon", id: "a5427e3d-ab6a-4211-ac38-825ef4df8320",
      previous: { icon, color: "blue" }, value: { icon: "square-pen", color: "blue" },
    };
    expect(pipelineCommandSchema.parse(command)).toEqual(command);
  },
);
