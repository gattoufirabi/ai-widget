import Script from "next/script"

import { ThemeProvider } from "@/components/theme-provider"

// Landing page of the chat service itself: explains how to embed the widget, and loads it (button at
// the bottom right) so an install can be tried without the client's website.
export default function Home() {
  return (
    <ThemeProvider>
      <main className="mx-auto max-w-2xl space-y-4 px-6 py-16 text-sm leading-relaxed">
        <h1 className="text-2xl font-semibold">Website assistant: chat widget</h1>
        <p>
          Add this tag to every page of the website, just before{" "}
          <code>&lt;/body&gt;</code>:
        </p>
        <pre className="overflow-x-auto rounded-xl bg-muted p-4 text-xs">
          {`<script src="https://<chat-host>/embed.js" defer
        data-position="right"
        data-lang="fr"></script>`}
        </pre>
        <ul className="list-disc space-y-1 ps-5">
          <li>
            <code>data-position</code>: <code>right</code> (default) or{" "}
            <code>left</code>.
          </li>
          <li>
            <code>data-lang</code>: <code>en</code>, <code>fr</code> or{" "}
            <code>ar</code>. Defaults to the page&apos;s{" "}
            <code>&lt;html lang&gt;</code>.
          </li>
          <li>
            <code>data-color</code>: button color (defaults to the color set in
            the admin panel).
          </li>
        </ul>
        <p>
          The site&apos;s origin must be listed in <code>FRAME_ANCESTORS</code>{" "}
          on this server, otherwise the browser refuses to show the chat.
          Preview the panel alone at{" "}
          <a className="underline" href="/embed">
            /embed
          </a>
          .
        </p>
        <p>
          Try it here: the chat button at the bottom right is the real widget, loaded with the tag above.
        </p>
      </main>
      <Script src="/embed.js" strategy="afterInteractive" data-position="right" />
    </ThemeProvider>
  )
}
