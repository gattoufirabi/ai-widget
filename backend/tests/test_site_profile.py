"""One install per client website: the prompt, widget texts and search tuning come from settings."""
from app.assistant_settings import AssistantSettings
from app.rag.prompts import PromptProfile, system_prompt


def test_prompt_names_the_organization_or_the_site_host():
    assert "website assistant of Boulangerie Dupont." in system_prompt(PromptProfile(organization="Boulangerie Dupont"))
    unnamed = system_prompt(PromptProfile(site_url="https://www.dupont.fr/"))
    assert "website assistant of www.dupont.fr." in unnamed and "MAC" not in unnamed


def test_finance_rules_only_with_the_finance_preset():
    general = system_prompt(PromptProfile(organization="Dupont"))
    finance = system_prompt(PromptProfile(organization="Acme Finance", preset="finance"))
    assert "investment advice" not in general
    assert "Acme Finance is a regulated financial intermediary" in finance and "{org}" not in finance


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
