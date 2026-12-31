from datetime import date, datetime
from typing import Tuple

from app.core.security import ensure_utc, utcnow


UNSAFE_FOOD_CONDITIONS = {"unsafe", "spoiled"}
UNSAFE_STORAGE_CONDITIONS = {"improper"}


def evaluate_food_safety(
    *,
    preparation_date: str,
    preparation_time: str,
    expiry_date: str,
    safe_consumption_deadline: datetime,
    food_condition: str,
    storage_condition: str,
) -> Tuple[bool, str, str]:
    """Validate food safety & perishability rules.

    Returns: (is_safe, target_status, safety_notes)
    """
    now = utcnow()
    deadline_utc = ensure_utc(safe_consumption_deadline)
    if deadline_utc is None:
        return False, "unsafe", "Safe consumption deadline is missing."

    notes: list[str] = []
    reasons: list[str] = []

    try:
        prep_d = date.fromisoformat(preparation_date)
        exp_d = date.fromisoformat(expiry_date)
        if exp_d < prep_d:
            reasons.append("Expiry date cannot be earlier than the preparation date.")
    except ValueError:
        reasons.append("Invalid preparation or expiry date format.")

    try:
        time_part = preparation_time if len(preparation_time) == 5 else preparation_time[:5]
        datetime.strptime(time_part, "%H:%M")
    except ValueError:
        reasons.append("Invalid preparation time format (expected HH:MM).")

    if food_condition in UNSAFE_FOOD_CONDITIONS:
        reasons.append(f"Food condition marked as '{food_condition}' fails safety screening.")
    if storage_condition in UNSAFE_STORAGE_CONDITIONS:
        reasons.append("Improper storage condition fails hygiene and temperature safety rules.")

    remaining_hours = (deadline_utc - now).total_seconds() / 3600.0
    if remaining_hours <= 0:
        return False, "expired", "Safe consumption deadline has already passed; listing is expired and blocked from matching."

    if reasons:
        return False, "unsafe", " ".join(reasons)

    if remaining_hours < 2:
        notes.append(f"Urgent pickup advised: only {remaining_hours:.1f}h remaining before safe deadline.")
    elif remaining_hours < 6:
        notes.append(f"Short safe window ({remaining_hours:.1f}h remaining). Prioritize nearby NGOs.")
    else:
        notes.append(f"Safety verified with {remaining_hours:.1f}h remaining before deadline.")

    if storage_condition == "hot_held":
        notes.append("Hot-held (>60°C) storage verified.")
    elif storage_condition == "refrigerated":
        notes.append("Cold-chain (<5°C) storage verified.")
    elif storage_condition == "ambient_clean":
        notes.append("Clean ambient storage recorded.")

    return True, "available", " ".join(notes)
