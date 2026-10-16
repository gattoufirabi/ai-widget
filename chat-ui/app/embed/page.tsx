import { ChatPanelClient } from "@/components/chat/chat-panel-client"
import { ThemeProvider } from "@/components/theme-provider"
import { fetchConfig } from "@/lib/backend"
import { normalizeLang } from "@/lib/i18n"

// The chat panel shown inside the iframe that embed.js adds to the website.
export default async function EmbedPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const one = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v) ?? null
  const theme = one(params.theme)
  const config = await fetchConfig()

  // forcedTheme: match the host page's light/dark theme (passed by embed.js) without storing it,
  // so chats embedded on pages with different themes never overwrite each other.
  return (
    <ThemeProvider
      forcedTheme={theme === "dark" || theme === "light" ? theme : undefined}
    >
      <ChatPanelClient
        config={config}
        lang={normalizeLang(one(params.lang))}
        initialPageUrl={one(params.page)}
      />
    </ThemeProvider>
  )
}
