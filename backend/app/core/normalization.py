import re

MARKET_KEY_ALIASES = {
    "amarawati": "amravati",
    "amrawati": "amravati",
    "amrawati frui & veg": "amravati",
    "amrawati fruit & veg": "amravati",
    "amravati frui & veg": "amravati",
    "amravati fruit & veg": "amravati",
}


def market_key(value: str) -> str:
    """Match user-facing mandi names with AGMARKNET's APMC-prefixed and variant spellings."""
    cleaned = re.sub(r"[-.,/()]+", " ", value.casefold())
    normalized = " ".join(cleaned.split())
    for prefix in ("agricultural produce market committee ", "apmc ", "market committee "):
        if normalized.startswith(prefix):
            normalized = normalized[len(prefix) :]
    canonical = normalized.removesuffix(" market").removesuffix(" apmc").strip()
    return MARKET_KEY_ALIASES.get(canonical, canonical)
