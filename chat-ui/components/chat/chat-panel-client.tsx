"use client"

import dynamic from "next/dynamic"

// The panel restores the conversation from sessionStorage when it is created, so it renders only
// in the browser (no server HTML that would then mismatch the restored messages).
export const ChatPanelClient = dynamic(() => import("./chat-panel").then((m) => m.ChatPanel), {
  ssr: false,
  loading: () => <div className="bg-background h-dvh" />,
})
