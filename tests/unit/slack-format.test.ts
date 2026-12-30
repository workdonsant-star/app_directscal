import { describe, expect, it } from "vitest";

import {
  buildSlackAnswerMessage,
  buildSlackConversationHistory,
  cleanSlackMentionText,
  computeSlackSignature,
  getSlackRepeatReaction,
  hasSlackScopes,
  isValidSlackSignature,
  mapSlackMember,
  replaceSlackFeedbackBlock,
  signSlackInstallState,
  verifySlackInstallState,
} from "@/lib/integrations/slack-format";

describe("slack signature", () => {
  it("accepts a fresh signature and rejects tampering or replay", () => {
    const body = '{"type":"event_callback"}';
    const timestamp = "1790000000";
    const signature = computeSlackSignature("segredo", timestamp, body);

    expect(
      isValidSlackSignature({ signingSecret: "segredo", rawBody: body, timestamp, signature, nowSeconds: 1790000010 }),
    ).toBe(true);
    expect(
      isValidSlackSignature({ signingSecret: "segredo", rawBody: `${body} `, timestamp, signature, nowSeconds: 1790000010 }),
    ).toBe(false);
    expect(
      isValidSlackSignature({ signingSecret: "segredo", rawBody: body, timestamp, signature, nowSeconds: 1790001000 }),
    ).toBe(false);
  });
});

describe("slack install state", () => {
  it("round-trips and expires", () => {
    const state = signSlackInstallState("chave", { organizationId: "org", userId: "user" }, 1000);

    expect(verifySlackInstallState("chave", state, 1100)).toMatchObject({ organizationId: "org", userId: "user" });
    expect(verifySlackInstallState("outra", state, 1100)).toBeNull();
    expect(verifySlackInstallState("chave", state, 1000 + 11 * 60)).toBeNull();
    expect(verifySlackInstallState("chave", `${state}x`, 1100)).toBeNull();
  });
});

describe("slack message", () => {
  it("removes mentions from the question", () => {
    expect(cleanSlackMentionText("<@U123ABC>   quem aprova   desconto?")).toBe("quem aprova desconto?");
  });

  it("renders answer, escaped sources and feedback buttons", () => {
    const message = buildSlackAnswerMessage(
      {
        auditId: "audit-1",
        status: "answered",
        answer: "Acima de 15% <exige> aprovação.",
        confidence: "alta",
        citations: [
          {
            chunkId: "c1",
            assetId: "a1",
            versionId: "v1",
            assetType: "sop",
            title: "Política | comercial",
            section: "Alçadas",
            versionNumber: "3",
            publishedAt: "2026-09-18T12:00:00.000Z",
            href: "/ativos-de-gestao/sops/a1#alcadas",
          },
        ],
      },
      "https://app.directscal.com",
    );

    expect(message.blocks[0]).toMatchObject({
      text: { text: "Acima de 15% &lt;exige&gt; aprovação." },
    });
    expect(JSON.stringify(message.blocks[1])).toContain(
      "<https://app.directscal.com/ativos-de-gestao/sops/a1#alcadas|Política ¦ comercial — Alçadas>",
    );
    expect(message.blocks[2]).toMatchObject({ type: "actions", block_id: "asset_feedback" });
    expect(message.text).toContain("Fonte: Política | comercial — Alçadas, versão 3");

    const replaced = replaceSlackFeedbackBlock(message.blocks, "nao_util");
    expect(replaced[2]).toMatchObject({ type: "context" });
  });
});

describe("slack conversation history", () => {
  it("keeps prior turns, strips the source footer and detects the bot", () => {
    const { botParticipated, history } = buildSlackConversationHistory(
      [
        { ts: "100.1", user: "UPESSOA", text: "<@UBOT> Como gero papéis?" },
        { ts: "100.2", user: "UBOT", bot_id: "B1", text: "Faça a call com o líder.\n\nFonte: Papéis — Objetivo, versão 2" },
        { ts: "100.25", user: "UPESSOA", text: "Vou faltar amanhã por um motivo particular." },
        { ts: "100.3", user: "UOUTRO", bot_id: "B9", text: "mensagem de outro bot" },
        { ts: "100.4", user: "UPESSOA", text: "Como deve ser a reunião?" },
        { ts: "100.5", user: "UPESSOA", text: "posterior" },
      ],
      { botUserId: "UBOT", currentTs: "100.4" },
    );

    expect(botParticipated).toBe(true);
    expect(history).toEqual([
      { role: "user", text: "Como gero papéis?" },
      { role: "assistant", text: "Faça a call com o líder." },
    ]);
  });

  it("reports threads the bot never joined", () => {
    expect(
      buildSlackConversationHistory(
        [
          { ts: "1.1", user: "UA", text: "oi" },
          { ts: "1.2", user: "UB", text: "tudo bem" },
        ],
        { botUserId: "UBOT", currentTs: "1.2" },
      ).botParticipated,
    ).toBe(false);
  });
});

describe("slack repeat reaction", () => {
  it("escalates from thumbs up to eyes to monocle as the same question repeats", () => {
    expect(getSlackRepeatReaction(0)).toBe("+1");
    expect(getSlackRepeatReaction(1)).toBe("eyes");
    expect(getSlackRepeatReaction(2)).toBe("face_with_monocle");
    expect(getSlackRepeatReaction(7)).toBe("face_with_monocle");
  });
});

describe("slack workspace members", () => {
  it("mantém só pessoas ativas e prefere o nome de exibição", () => {
    expect(
      mapSlackMember({
        id: "U1",
        name: "ana.souza",
        real_name: "Ana Souza",
        profile: { display_name: "Ana", image_72: "https://avatars.slack-edge.com/a.png" },
      }),
    ).toEqual({ userId: "U1", name: "Ana", avatarUrl: "https://avatars.slack-edge.com/a.png", position: null });
    expect(mapSlackMember({ id: "U2", real_name: "Bruno Lima", profile: { display_name: " " } })).toMatchObject({
      name: "Bruno Lima",
      avatarUrl: null,
    });
  });

  it("descarta bots, desativados, convidados, o Slackbot e fotos fora de HTTPS", () => {
    expect(mapSlackMember({ id: "U3", real_name: "Bot", is_bot: true })).toBeNull();
    expect(mapSlackMember({ id: "U4", real_name: "Saiu", deleted: true })).toBeNull();
    expect(mapSlackMember({ id: "U5", real_name: "Convidado", is_restricted: true })).toBeNull();
    expect(mapSlackMember({ id: "U6", real_name: "Convidado", is_ultra_restricted: true })).toBeNull();
    expect(mapSlackMember({ id: "USLACKBOT", real_name: "Slackbot" })).toBeNull();
    expect(mapSlackMember({ id: "U7" })).toBeNull();
    expect(
      mapSlackMember({ id: "U8", real_name: "Carla", profile: { image_72: "http://x/y.png" } })?.avatarUrl,
    ).toBeNull();
  });
});

describe("perfis de liderança do Slack", () => {
  it("traz o cargo do perfil e permite convidados ativos na seleção de lideranças", () => {
    expect(mapSlackMember({ id: "U90", real_name: "Ana", is_restricted: true, profile: { title: "  Diretora  " } }, true)).toMatchObject({ position: "Diretora", name: "Ana" });
    expect(mapSlackMember({ id: "U91", real_name: "João", is_ultra_restricted: true }, true)).toMatchObject({ position: null });
    expect(mapSlackMember({ id: "U92", real_name: "Bot", is_bot: true }, true)).toBeNull();
    expect(mapSlackMember({ id: "U93", real_name: "Saiu", deleted: true }, true)).toBeNull();
  });
});

describe("slack scopes", () => {
  it("identifica instalações sem as permissões novas", () => {
    expect(hasSlackScopes("chat:write,users:read,im:write", ["users:read", "im:write"])).toBe(true);
    expect(hasSlackScopes("chat:write,users:read", ["users:read", "im:write"])).toBe(false);
    expect(hasSlackScopes(null, ["users:read"])).toBe(false);
  });
});
