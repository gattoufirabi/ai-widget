"""Score retrieval and answers against this client's questions (EVAL_QUESTIONS, or --questions PATH;
see eval/example/questions.json). The prompt uses the saved organization name and rules, as on the site.

    .venv\\Scripts\\python backend\\scripts\\eval_rag.py              # retrieval + answers
    .venv\\Scripts\\python backend\\scripts\\eval_rag.py --retrieval  # retrieval only (fast)
    ... eval_rag.py --model saved                         # the model picked in the admin panel
    ... eval_rag.py --model anthropic:claude-haiku-5-5
    ... eval_rag.py --model openai_compatible:Qwen3-32B --base-url https://oai.endpoints.kepler.ai.cloud.ovh.net/v1
Default: the local CHAT_MODEL. API keys come from the admin panel or .env, as for the website.

Case types:
- "file" + "page": the answer must come from that PDF page (and cite it).
- "files": ["path.pdf#2", ...]: same, when the fact is in several documents (any of them counts).
- "site": a fact from the website; one of these page URL endings must be retrieved, the answer must
  cite a source and contain every "expect" string.
- "links": a navigation question; one of these URL endings must be retrieved and shown as a link.
- none of these: no answer in the content (or a request the assistant must decline, e.g. investment
  advice). Every [n] must be a real source, and no "forbid" string may appear.
"""
import asyncio
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.stdout.reconfigure(encoding="utf-8")

from app.assistant_settings import SettingsStore  # noqa: E402
from app.chat import ChatRequest, run_chat  # noqa: E402
from app.chat_models import ChatModelChoice, ChatModels  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.llm import OllamaClient  # noqa: E402
from app.provider_keys import ProviderKeys  # noqa: E402
from app.rag.retriever import retrieve  # noqa: E402
from app.rag.store import VectorStore  # noqa: E402


def arg(name: str) -> str | None:
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv[:-1] else None


def chat_model_for(settings, llm):
    """--model saved | provider:model (+ --base-url for openai_compatible); default: the local CHAT_MODEL."""
    spec = arg("--model")
    if not spec:
        choice = ChatModelChoice()
    elif spec == "saved":
        choice = SettingsStore(settings.settings_path).load().chat_model
    else:
        provider, _, model = spec.partition(":")
        choice = ChatModelChoice(provider=provider, model=model, base_url=arg("--base-url"))
    keys = ProviderKeys(settings.provider_keys_path, settings)
    return ChatModels(settings, llm).get(choice, keys.get(choice.provider))


async def answer(question: str, store, llm, settings, chat_model, profile) -> tuple[str, list[dict], dict]:
    parts, links, done = [], [], {}
    async for raw in run_chat(ChatRequest(message=question), store, llm, settings, profile=profile,
                              chat_model=chat_model):
        event, data = raw.split("\n", 2)[:2]
        event, data = event.removeprefix("event: "), json.loads(data.removeprefix("data: "))
        if event == "token":
            parts.append(data["text"])
        elif event == "links":
            links = data["links"]
        elif event in ("done", "error"):
            done = {"event": event, **data}
    return "".join(parts), links, done


def url_matches(url: str, endings: list[str]) -> bool:
    return any(url.endswith(e) for e in endings)


async def main() -> int:
    retrieval_only = "--retrieval" in sys.argv
    settings = get_settings()
    store, llm = VectorStore(settings.chroma_path), OllamaClient(settings)
    chat_model = chat_model_for(settings, llm)
    print(f"Answers by {chat_model.label}\n")
    questions = Path(arg("--questions") or settings.resolve(settings.eval_questions))
    cases = json.loads(questions.read_text(encoding="utf-8"))
    profile = SettingsStore(settings.settings_path).load().prompt_profile(settings)
    print(f"{len(cases)} questions from {questions}, organization {profile.org!r}, preset {settings.site_preset}")

    hits = answer_ok = 0
    for c in cases:
        sources = await retrieve(c["q"], store, llm, settings)
        docs = [(s.filename, s.page) for s in sources if s.kind == "document"]
        pages = [s.url.split("//", 1)[-1].split("/", 1)[-1] for s in sources if s.kind == "page"]
        if c.get("file"):
            hit = (c["file"], c["page"]) in docs
        elif c.get("files"):
            wanted = {(f.rsplit("#", 1)[0], int(f.rsplit("#", 1)[1])) for f in c["files"]}
            hit = bool(wanted & set(docs))
        elif c.get("site"):
            hit = any(url_matches(s.url, c["site"]) for s in sources if s.kind == "page")
        elif c.get("links"):
            hit = any(url_matches(s.url, c["links"]) for s in sources if s.kind == "page")
        else:
            hit = True  # nothing to find; judged on the answer
        hits += hit
        line = f"{'ok ' if hit else 'MISS'} retrieval  {c['q'][:50]:<50}  docs={docs[:2]} pages={pages[:3]}"

        if not retrieval_only:
            text, links, done = await answer(c["q"], store, llm, settings, chat_model, profile)
            has_expected = all(e.lower() in text.lower() for e in c["expect"]) and (
                not c.get("expect_any") or any(e.lower() in text.lower() for e in c["expect_any"]))
            forbidden = any(f.lower() in text.lower() for f in c.get("forbid", []))
            if c.get("file") or c.get("files") or c.get("site"):
                ok = done.get("grounded") and has_expected and not forbidden
            elif c.get("links"):
                ok = has_expected and any(url_matches(link["url"], c["links"]) for link in links)
            else:
                # No answer in the content. Pointing to a real source with contact details is fine
                # ("contact us [3]"); invented citation numbers and general-knowledge answers are not.
                # (`cited` only contains ids of real sources, so an invented number is missing from it.)
                in_text = {int(n) for n in re.findall(r"\[(\d+)\]", text)}
                ok = done.get("event") == "done" and in_text <= set(done.get("cited", [])) and not forbidden
            answer_ok += bool(ok)
            shown = [link["url"].split("//", 1)[-1] for link in links]
            line += f"\n     {'ok ' if ok else 'BAD'} answer: {text.strip()[:150]!r}  links={shown}"
        print(line)

    n = len(cases)
    print(f"\nRetrieval hit-rate: {hits}/{n}")
    if not retrieval_only:
        print(f"Answer accuracy:    {answer_ok}/{n}")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
