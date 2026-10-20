"""Shared FastAPI dependencies (one instance per process). Tests override them via app.dependency_overrides."""
from functools import lru_cache

from fastapi import Depends

from app.assistant_settings import SettingsStore
from app.chat_models import ChatModels
from app.config import get_settings
from app.conversation_log import ConversationLog
from app.llm import OllamaClient
from app.provider_keys import ProviderKeys
from app.rag.store import VectorStore, open_store
from app.usage_limits import VisitorUsage


@lru_cache
def get_store() -> VectorStore:
    return open_store(get_settings())


@lru_cache
def get_llm() -> OllamaClient:
    return OllamaClient(get_settings())


@lru_cache
def get_settings_store() -> SettingsStore:
    return SettingsStore(get_settings().settings_path)


@lru_cache
def get_conversation_log() -> ConversationLog:
    return ConversationLog(get_settings().log_path)


@lru_cache
def get_provider_keys() -> ProviderKeys:
    return ProviderKeys(get_settings().provider_keys_path, get_settings())


_chat_models: dict[int, ChatModels] = {}


def get_chat_models(llm: OllamaClient = Depends(get_llm)) -> ChatModels:
    """One registry per local client (tests inject a fake one through get_llm)."""
    if id(llm) not in _chat_models:
        _chat_models[id(llm)] = ChatModels(get_settings(), llm)
    return _chat_models[id(llm)]


@lru_cache
def get_visitor_usage() -> VisitorUsage:
    return VisitorUsage()
