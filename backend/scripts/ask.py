"""Ask the assistant from the terminal, using the same pipeline as POST /chat (no server needed).

    .venv\\Scripts\\python backend\\scripts\\ask.py "What are your opening hours?"
    .venv\\Scripts\\python backend\\scripts\\ask.py          # interactive, keeps conversation history
"""
import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")  # Arabic/French output on Windows consoles

from app.chat import ChatRequest, run_chat  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.llm import OllamaClient  # noqa: E402
from app.rag.store import VectorStore  # noqa: E402


async def ask(question: str, history: list[dict], store: VectorStore, llm: OllamaClient) -> str:
    settings = get_settings()
    answer = []
    async for raw in run_chat(ChatRequest(message=question, history=history), store, llm, settings):
        event, data = raw.split("\n", 2)[:2]
        event, data = event.removeprefix("event: "), json.loads(data.removeprefix("data: "))
        if event == "sources":
            for s in data["sources"]:
                print(f"  [{s['id']}] {s['filename']} p.{s['page']}  (score {s['score']})")
            if not data["sources"]:
                print("  (no relevant sources)")
            print()
        elif event == "token":
            answer.append(data["text"])
            print(data["text"], end="", flush=True)
        elif event == "done":
            print(f"\n\n  cited={data['cited']} grounded={data['grounded']} "
                  f"first_token={data['first_token_ms']}ms total={data['latency_ms']}ms")
        elif event == "error":
            print(f"\n  ERROR: {data['message']} (see log above)")
    return "".join(answer)


async def main() -> None:
    settings = get_settings()
    store, llm = VectorStore(settings.chroma_path), OllamaClient(settings)
    if len(sys.argv) > 1:
        await ask(" ".join(sys.argv[1:]), [], store, llm)
        return

    history: list[dict] = []
    print("Ask a question (empty line to quit).")
    while question := input("\n> ").strip():
        answer = await ask(question, history, store, llm)
        history += [{"role": "user", "content": question}, {"role": "assistant", "content": answer}]


if __name__ == "__main__":
    asyncio.run(main())
