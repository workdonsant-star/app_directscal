"use client";

// Seletor de emoji das reações dos comentários: emoji-picker-react (MIT), com dataset em português
// carregado sob demanda e emoji no estilo Apple para o mesmo desenho em qualquer sistema. É a exceção
// deliberada à regra de "sem emoji na interface": vale só para reações, escolhidas pela pessoa.
import EmojiPicker, { EmojiStyle, type EmojiClickData } from "emoji-picker-react";
import { useTheme } from "next-themes";

const loadPortugueseEmojis = () => import("emoji-picker-react/data/emojis-pt");

// Reações rápidas na abertura; o + expande o seletor completo com busca e categorias.
const quickReactions = ["1f44d", "2764-fe0f", "1f602", "1f62e", "1f64f", "1f389", "2705"];

const labels = {
  searchPlaceholder: "Buscar emoji",
  searchLabel: "Buscar emoji",
  searchClear: "Limpar busca",
  searchResultsNone: "Nenhum emoji encontrado",
  searchResultsOne: "1 emoji encontrado",
  searchResultsMany: "%n emojis encontrados",
  searchResults: "Resultados",
  categoryNavigation: "Categorias de emoji",
  reactions: "Reações rápidas",
  expandReactions: "Ver todos os emojis",
  loading: "Carregando emojis",
  loadingError: "Não foi possível carregar os emojis.",
  retryLoading: "Tentar novamente",
  skinToneNeutral: "Tom de pele padrão",
  skinToneLight: "Tom de pele claro",
  skinToneMediumLight: "Tom de pele médio-claro",
  skinToneMedium: "Tom de pele médio",
  skinToneMediumDark: "Tom de pele médio-escuro",
  skinToneDark: "Tom de pele escuro",
};

export default function DemoDrEmojiPicker({ onPick }: { onPick: (unified: string) => void }) {
  const { resolvedTheme } = useTheme();
  const pick = (emoji: EmojiClickData) => onPick(emoji.unified);
  return (
    <EmojiPicker
      reactionsDefaultOpen
      reactions={quickReactions}
      onReactionClick={pick}
      onEmojiClick={pick}
      emojiStyle={EmojiStyle.APPLE}
      emojiData={loadPortugueseEmojis}
      colorScheme={resolvedTheme === "dark" ? "dark" : "light"}
      labels={labels}
      previewConfig={{ showPreview: false }}
      lazyLoadEmojis
      autoFocusSearch
      width={320}
      height={380}
    />
  );
}
