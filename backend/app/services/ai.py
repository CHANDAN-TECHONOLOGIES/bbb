"""Gemini AI integration. All functions degrade gracefully when no API
key is configured so the platform works offline."""

import json
import logging

from app.core.config import get_settings

log = logging.getLogger(__name__)
settings = get_settings()


def _client():
    if not settings.gemini_api_key:
        return None
    try:
        import google.generativeai as genai
        genai.configure(api_key=settings.gemini_api_key)
        return genai.GenerativeModel(settings.gemini_model)
    except Exception as e:  # noqa: BLE001
        log.warning("Gemini init failed: %s", e)
        return None


def _generate(prompt: str, fallback):
    model = _client()
    if not model:
        return fallback
    try:
        return model.generate_content(prompt).text
    except Exception as e:  # noqa: BLE001
        log.warning("Gemini call failed: %s", e)
        return fallback


def analyze_review_sentiment(text: str) -> str:
    out = _generate(
        f"Classify the sentiment of this review as exactly one word: positive, neutral, or negative.\nReview: {text}",
        "neutral",
    )
    word = (out or "").strip().lower()
    return word if word in ("positive", "neutral", "negative") else "neutral"


def summarize_reviews(reviews: list[str]) -> str:
    joined = "\n".join(f"- {r}" for r in reviews[:50])
    return _generate(
        "Summarize these customer reviews in 3-4 sentences and list the top 3 strengths and top 3 complaints.\n" + joined,
        "Not enough data for an AI summary yet.",
    )


def suggest_reply(review_body: str, business_name: str) -> str:
    return _generate(
        f"Write a short, professional public reply (2-3 sentences) from {business_name} to this customer review.\nReview: {review_body}",
        "Thank you for your feedback! We appreciate you taking the time to share your experience.",
    )


def business_insights(stats: dict) -> str:
    return _generate(
        "You are a business analyst. Given these stats as JSON, give 5 short actionable recommendations.\n"
        + json.dumps(stats)[:4000],
        "AI insights unavailable. Track orders, bookings and reviews to generate insights.",
    )


def suggest_catalog_items(category_slug: str, business_name: str, kind: str,
                          existing: list[str], hint: str | None = None) -> list[dict]:
    """Category-aware item/recipe suggestions. Returns [{name, price, description}]."""
    prompt = (
        f"You are a consultant for a '{category_slug}' business named '{business_name}'.\n"
        f"Suggest 8 popular {kind.replace('_', ' ')} items this business should offer. "
        f"For each give: name, a realistic price in INR (number), and a one-line description. "
        f"Existing items (do NOT repeat): {', '.join(existing[:30]) or 'none'}."
        + (f"\nExtra context from owner: {hint}" if hint else "")
        + "\nRespond ONLY with a JSON array like "
        '[{"name":"...","price":199,"description":"..."}]. No markdown.'
    )
    raw = _generate(prompt, "[]")
    try:
        start, end = raw.find("["), raw.rfind("]")
        items = json.loads(raw[start:end + 1])
        return [i for i in items if isinstance(i, dict) and i.get("name")][:8]
    except Exception:  # noqa: BLE001
        return []


def copilot_chat(message: str, context: dict) -> str:
    """General business copilot: answers questions using live business stats."""
    prompt = (
        "You are BizPilot, an AI assistant inside a business management app. "
        "Answer concisely (max 150 words) and practically.\n"
        f"Business context (JSON): {json.dumps(context)[:3000]}\n"
        f"Owner asks: {message}"
    )
    return _generate(prompt, "AI assistant is unavailable right now. Please try again later.")


def describe_business_images(category_slug: str, business_name: str, city: str | None) -> list[str]:
    """Suggest search terms/keywords an owner can use to find real photos of
    their business type (used to prefill image suggestions)."""
    return _generate(
        f"List 5 short stock-photo search keywords (comma separated) for a '{category_slug}' "
        f"business named '{business_name}' in {city or 'India'}. Keywords only.",
        f"{category_slug} interior, {category_slug} food, {category_slug} service, commercial, India",
    )
