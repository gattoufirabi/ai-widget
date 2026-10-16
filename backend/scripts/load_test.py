"""Concurrent chat load test: N simulated visitors, reports time to first token and total time.

    .venv\\Scripts\\python backend\\scripts\\load_test.py http://localhost:3001/api/chat --users 5 --rounds 2

Point it at the chat-ui proxy (as visitors use it) or the backend's /chat. Each simulated visitor sends
a different X-Forwarded-For so the per-IP rate limit doesn't interfere.
"""
import argparse
import asyncio
import statistics
import time

import httpx

QUESTIONS = [
    "What are your opening hours?",
    "Combien coûte le plan Pro ?",
    "How do I request a quote?",
    "Où puis-je voir vos formations ?",
    "How long is the product warranty?",
    "ما هي مدة الضمان؟",
]


async def one_chat(client: httpx.AsyncClient, url: str, question: str, ip: str) -> tuple[float, float, bool]:
    started = time.perf_counter()
    first = None
    ok = False
    async with client.stream("POST", url, json={"message": question}, headers={"X-Forwarded-For": ip}) as resp:
        async for line in resp.aiter_lines():
            if first is None and line.startswith("event: token"):
                first = time.perf_counter() - started
            if line.startswith("event: done"):
                ok = True
    return first or float("nan"), time.perf_counter() - started, ok


async def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--users", type=int, default=5)
    parser.add_argument("--rounds", type=int, default=2)
    args = parser.parse_args()

    async with httpx.AsyncClient(timeout=300) as client:
        results = []
        wall = time.perf_counter()
        for r in range(args.rounds):
            batch = [one_chat(client, args.url, QUESTIONS[(r * args.users + u) % len(QUESTIONS)], f"10.0.{r}.{u}")
                     for u in range(args.users)]
            results += await asyncio.gather(*batch)
        wall = time.perf_counter() - wall

    firsts = sorted(f for f, _, ok in results if ok)
    totals = sorted(t for _, t, ok in results if ok)
    failed = sum(not ok for *_, ok in results)

    def pct(values, p):
        return values[min(len(values) - 1, int(p * len(values)))] if values else float("nan")

    print(f"{len(results)} chats ({args.users} concurrent x {args.rounds} rounds) in {wall:.1f}s, {failed} failed")
    print(f"first token: median {statistics.median(firsts):.2f}s, p95 {pct(firsts, 0.95):.2f}s")
    print(f"full answer: median {statistics.median(totals):.2f}s, p95 {pct(totals, 0.95):.2f}s")


if __name__ == "__main__":
    asyncio.run(main())
