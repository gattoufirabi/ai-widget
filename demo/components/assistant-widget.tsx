import Script from "next/script";

// Loads the Acme Assistant chat button (served by chat-ui), exactly as the real website will.
const assistantUrl = process.env.NEXT_PUBLIC_ASSISTANT_URL ?? "http://localhost:3001";

export function AssistantWidget() {
  return <Script src={`${assistantUrl}/embed.js`} strategy="afterInteractive" data-position="right" />;
}
