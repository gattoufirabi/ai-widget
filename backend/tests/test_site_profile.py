"""One install per client website: the prompt, widget texts and search tuning come from settings."""
from app.assistant_settings import AssistantSettings
from app.rag.prompts import PromptProfile, format_context, system_prompt
from app.rag.retriever import Source


def test_prompt_names_the_organization_or_the_site_host():
    assert "website assistant of Boulangerie Dupont." in system_prompt(PromptProfile(organization="Boulangerie Dupont"))
    unnamed = system_prompt(PromptProfile(site_url="https://www.dupont.fr/"))
    assert "website assistant of www.dupont.fr." in unnamed and "MAC" not in unnamed


def test_finance_rules_only_with_the_finance_preset():
    general = system_prompt(PromptProfile(organization="Dupont"))
    finance = system_prompt(PromptProfile(organization="Acme Finance", preset="finance"))
    assert "investment advice" not in general
    assert "Acme Finance is a regulated financial intermediary" in finance and "{org}" not in finance


def test_page_citation_example_has_no_fixed_number():
    # A literal "Contact page [3]" was copied by the model even with fewer than 3 sources.
    prompt = system_prompt(PromptProfile(organization="Dupont"))
    assert 'see our Contact page [n]' in prompt and "Contact page [3]" not in prompt


def test_context_states_which_numbers_exist():
    page = Source(id=1, kind="page", title="Home", text="Hello", similarity=0.9, url="https://x.fr/")
    doc = Source(id=2, kind="document", title="Guide", text="Text", similarity=0.8, filename="g.pdf", page=1)
    profile = PromptProfile(organization="Dupont")
    assert format_context([page], profile).startswith("CONTEXT: 1 source, numbered [1]. Cite only these numbers.")
    assert format_context([page, doc], profile).startswith("CONTEXT: 2 sources, numbered [1] to [2].")


def test_business_rules_become_rules_one_per_line():
    profile = PromptProfile(organization="Dupont", business_rules="- Never quote prices for wedding cakes.\n\nOrders close at 18:00.")
    prompt = system_prompt(profile)
    assert "- Never quote prices for wedding cakes.\n- Orders close at 18:00.\n- Figures on website pages" in prompt


def test_widget_gets_name_and_suggestions_but_never_rules(settings):
    current = AssistantSettings(organization_name="Dupont", business_rules="secret rule", extra_instructions="tone")
    public = current.public()
    assert public["organization_name"] == "Dupont" and public["suggestions"]["fr"]
    assert "secret rule" not in str(public) and "tone" not in str(public)
    profile = current.prompt_profile(settings.model_copy(update={"site_preset": "finance"}))
    assert profile.preset == "finance" and profile.organization == "Dupont"
