import re

from app.topics import Topic


INTENT_LABELS = {
    "refund_timing": "Refund timing",
    "return_window": "Return window",
    "exchanges": "Exchanges",
    "tracking": "Order tracking",
    "delivery_timing": "Delivery timing",
    "warranty_claim": "Warranty claims",
    "payment_methods": "Payment methods",
    "returns": "Other return questions",
    "delivery": "Other delivery questions",
    "warranty": "Other warranty questions",
    "payments": "Other payment questions",
    "general": "Other support questions",
}

INTENT_PATTERNS = (
    (Topic.RETURNS, "refund_timing", r"(?=.*\brefunds?\b)(?=.*\b(?:when|time|long|days)\b)"),
    (Topic.RETURNS, "return_window", r"(?=.*\breturns?\b)(?=.*\b(?:when|long|days|deadline|window)\b)"),
    (Topic.RETURNS, "exchanges", r"\bexchang(?:e|es|ed|ing)\b"),
    (Topic.DELIVERY, "tracking", r"\btrack(?:ing)?\b|\bwhere is (?:my|the) order\b"),
    (Topic.DELIVERY, "delivery_timing", r"\b(?:deliver(?:y|ed)|shipping|arrive|arrival)\b.*\b(?:when|long|time|days)\b|\b(?:when|long)\b.*\b(?:deliver|arriv|ship)\w*"),
    (Topic.WARRANTY, "warranty_claim", r"(?=.*\bwarrant(?:y|ies)\b)(?=.*\bclaims?\b)"),
    (Topic.PAYMENTS, "payment_methods", r"\b(?:payment methods?|cards?|paypal|apple pay|google pay)\b"),
)

TOPIC_PATTERNS = {
    Topic.RETURNS: r"\b(?:returns?|refunds?)\b",
    Topic.DELIVERY: r"\b(?:delivery|shipping|ship|package|order|courier)\b",
    Topic.WARRANTY: r"\b(?:warranty|warranties|coverage)\b",
    Topic.PAYMENTS: r"\b(?:payments?|pay|billing|invoice|charge)\b",
}


def support_intent(question: str, topic: Topic | None) -> str:
    text = " ".join(question.lower().split())
    for category, intent, pattern in INTENT_PATTERNS:
        if (topic is None or topic == category) and re.search(pattern, text):
            return intent
    if topic is not None:
        return topic.value
    return next(
        (category.value for category, pattern in TOPIC_PATTERNS.items() if re.search(pattern, text)),
        "general",
    )
