"""Assistant settings the site manager can edit (admin panel), stored as JSON in DATA_DIR."""
import json
import threading
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, Field, HttpUrl

from app.chat_models import ChatModelChoice
from app.config import Settings
from app.rag.prompts import PromptProfile

_lock = threading.Lock()


class Greeting(BaseModel):
    en: str = Field("Hello! I'm the website assistant. Ask me about our services or documents.", max_length=500)
    fr: str = Field("Bonjour ! Je suis l'assistant du site. Posez-moi vos questions sur nos services ou nos documents.",
                    max_length=500)
    ar: str = Field("مرحبًا! أنا مساعد الموقع. اسألني عن خدماتنا أو وثائقنا.", max_length=500)


SuggestionList = Annotated[list[Annotated[str, Field(max_length=120)]], Field(max_length=4)]


class Suggestions(BaseModel):
    """Example questions the widget offers before the first message (in the page's language)."""
    en: SuggestionList = Field(default_factory=lambda: ["What services do you offer?", "How can I contact you?"])
    fr: SuggestionList = Field(default_factory=lambda: ["Quels services proposez-vous ?", "Comment vous contacter ?"])
    ar: SuggestionList = Field(default_factory=lambda: ["ما هي الخدمات التي تقدمونها؟", "كيف يمكنني التواصل معكم؟"])


class LimitMessage(BaseModel):
    """What visitors read when a token limit is reached, in the language of their question."""
    en: str = Field("The assistant has reached its usage limit for now. Please try again later or contact us.",
                    max_length=500)
    fr: str = Field("L'assistant a atteint sa limite d'utilisation pour le moment. Réessayez plus tard ou "
                    "contactez-nous.", max_length=500)
    ar: str = Field("وصل المساعد إلى حد الاستخدام في الوقت الحالي. يرجى المحاولة لاحقًا أو التواصل معنا.",
                    max_length=500)


class UsageLimits(BaseModel):
    """Token limits (input + output), 0 = no limit. See app/usage_limits.py."""
    visitor_daily_tokens: int = Field(0, ge=0, le=100_000_000)  # per visitor (client IP) per UTC day
    platform_daily_tokens: int = Field(0, ge=0, le=10_000_000_000)  # all visitors, per UTC day
    platform_monthly_tokens: int = Field(0, ge=0, le=100_000_000_000)  # all visitors, per calendar month (UTC)
    message: LimitMessage = Field(default_factory=LimitMessage)


class AssistantSettings(BaseModel):
    assistant_name: str = Field("Assistant", min_length=1, max_length=60)
    # The organization the website belongs to, as the assistant names it ("Boulangerie Dupont", "Cabinet Martin").
    # Empty: the website's host name.
    organization_name: str = Field("", max_length=80)
    greeting: Greeting = Field(default_factory=Greeting)
    suggestions: Suggestions = Field(default_factory=Suggestions)
    # Rules of this business, with the same weight as the core rules (one per line), e.g. "Never quote a
    # price for custom orders: suggest the contact form." Written by the trusted site manager.
    business_rules: str = Field("", max_length=3000)
    # Appended to the system prompt (tone, topics to stress...); the rules take precedence.
    extra_instructions: str = Field("", max_length=2000)
    color: str = Field("#c2410c", pattern=r"^#[0-9a-fA-F]{6}$")
    contact_url: HttpUrl | None = None
    # Which model writes the answers: self-hosted (default) or a public AI API
    chat_model: ChatModelChoice = Field(default_factory=ChatModelChoice)
    usage_limits: UsageLimits = Field(default_factory=UsageLimits)

    def public(self) -> dict:
        """What the chat widget may see (no rules or instructions, no model choice)."""
        return {
            "assistant_name": self.assistant_name,
            "organization_name": self.organization_name,
            "greeting": self.greeting.model_dump(),
            "suggestions": self.suggestions.model_dump(),
            "color": self.color,
            "contact_url": str(self.contact_url) if self.contact_url else None,
        }

    def prompt_profile(self, settings: Settings) -> PromptProfile:
        return PromptProfile(organization=self.organization_name, business_rules=self.business_rules,
                             extra_instructions=self.extra_instructions, preset=settings.site_preset,
                             site_url=settings.site_url)


class SettingsStore:
    def __init__(self, path: Path):
        self.path = path

    def load(self) -> AssistantSettings:
        if not self.path.exists():
            return AssistantSettings()
        return AssistantSettings.model_validate_json(self.path.read_text(encoding="utf-8"))

    def save(self, settings: AssistantSettings) -> AssistantSettings:
        with _lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(settings.model_dump(mode="json"), ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(self.path)  # atomic: a crash never leaves a half-written file
        return settings
