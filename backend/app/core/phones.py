import re


def normalize_phone(phone: str | None, *, strict: bool = True) -> str | None:
    """Normalize a phone number to +<country-code><number>.

    Indian 10-digit numbers are assumed to be +91. Strict mode requires
    10-15 digits after the plus sign.
    """
    if phone is None:
        return None
    raw = phone.strip()
    if not raw:
        return None
    digits = re.sub(r"\D", "", raw)
    if not digits:
        raise ValueError("Phone number is required")
    if raw.startswith("+"):
        normalized = "+" + digits
    elif len(digits) == 10:
        normalized = "+91" + digits
    elif len(digits) == 11 and digits.startswith("0"):
        normalized = "+91" + digits[1:]
    elif len(digits) == 12 and digits.startswith("91"):
        normalized = "+" + digits
    elif len(digits) == 13 and digits.startswith("091"):
        normalized = "+91" + digits[3:]
    else:
        normalized = "+" + digits
    if strict and not re.fullmatch(r"\+\d{10,15}", normalized):
        raise ValueError("Enter a valid phone number with country code")
    return normalized


def phone_candidates(phone: str) -> set[str]:
    """Possible stored representations for legacy unnormalized phone values."""
    raw = phone.strip()
    digits = re.sub(r"\D", "", raw)
    candidates = {raw, digits}
    try:
        normalized = normalize_phone(phone, strict=True)
    except ValueError:
        normalized = None
    if normalized:
        candidates.add(normalized)
    if len(digits) == 10:
        candidates.update({digits, "0" + digits, "91" + digits, "+91" + digits, normalized or ""})
    elif len(digits) == 12 and digits.startswith("91"):
        national = digits[2:]
        candidates.update({digits, national, "0" + national, "+" + digits, normalized or ""})
    return {c for c in candidates if c}
