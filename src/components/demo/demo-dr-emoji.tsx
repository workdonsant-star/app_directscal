"use client";

import { useState } from "react";

// Emoji das reações no mesmo desenho do seletor (estilo Apple, do pacote emoji-datasource via CDN
// que o emoji-picker-react usa). Fica separado do seletor para os comentários não carregarem a biblioteca.
const emojiCdn = "https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64/";

export function demoDrEmojiChar(unified: string) {
  return String.fromCodePoint(...unified.split("-").map((code) => parseInt(code, 16)));
}

export function DemoDrEmoji({ unified, size = 16 }: { unified: string; size?: number }) {
  const [loaded, setLoaded] = useState("");
  const symbol = demoDrEmojiChar(unified);
  return (
    <span role="img" aria-label={symbol} className="inline-grid shrink-0 place-items-center align-middle leading-none select-none"
      style={{ width:size, height:size, fontSize:size }}>
      {loaded!==unified && <span aria-hidden className="col-start-1 row-start-1">{symbol}</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- a reação usa o mesmo arquivo do seletor */}
      <img src={`${emojiCdn}${unified}.png`} alt="" width={size} height={size} loading="lazy" draggable={false}
        onLoad={()=>setLoaded(unified)} onError={()=>setLoaded("")}
        className="col-start-1 row-start-1" style={{opacity:loaded===unified?1:0}} />
    </span>
  );
}
