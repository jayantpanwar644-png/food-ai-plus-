import math
import re
from typing import Any, Dict, Optional, Tuple

from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.security import ensure_utc, utcnow
from app.models.donation import Donation, DonationRequest, FoodRequirement, MatchResult
from app.models.user import User


WEIGHTS = {
    "category": 0.25,
    "quantity": 0.20,
    "distance": 0.20,
    "freshness": 0.20,
    "pickup_feasibility": 0.15,
}

NON_VEG_KEYWORDS = {
    "chicken", "mutton", "beef", "pork", "fish", "prawn", "shrimp", "meat",
    "lamb", "egg", "eggs", "biryani chicken", "kebab", "non-veg", "nonveg", "seafood",
}
VEG_KEYWORDS = {
    "veg", "vegetable", "vegetarian", "pulao", "paneer", "dal", "lentil", "rice",
    "curry", "roti", "chapati", "naan", "khichdi", "idli", "dosa", "sambar",
    "sabzi", "chana", "rajma", "salad", "vegan", "plant", "aloo", "gobi", "meal",
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(r * c, 2)


def _tokenize(text: str | None) -> set[str]:
    if not text:
        return set()
    return set(re.findall(r"[a-z]+", text.lower()))


def _detect_veg_conflict(donation: Donation, req: FoodRequirement) -> bool:
    don_tokens = _tokenize(f"{donation.food_name} {donation.food_description}")
    req_tokens = _tokenize(f"{req.required_food_name} {req.additional_requirements}")
    req_strict_veg = req.food_category == "Vegetarian" or (
        "vegetarian" in req_tokens and ("only" in req_tokens or "strict" in req_tokens)
    )
    if req_strict_veg and donation.food_category == "Non-Vegetarian":
        return True
    if req_strict_veg and (don_tokens & NON_VEG_KEYWORDS):
        # Allow if donation explicitly says "no meat" / "veg" wouldn't contain meat keywords normally
        if "vegetarian" not in don_tokens:
            return True
    return False


def score_category(donation: Donation, req: FoodRequirement) -> Tuple[float, str, bool]:
    """Return (score 0-100, explanation, hard_incompatible)."""
    d_cat = donation.food_category
    r_cat = req.food_category

    if _detect_veg_conflict(donation, req):
        return (
            0.0,
            f"Incompatible: '{donation.food_category}' ({donation.food_name}) conflicts with strict Vegetarian requirement.",
            True,
        )

    if d_cat == r_cat:
        # Extra check on name overlap for transparency
        d_tok = _tokenize(donation.food_name)
        r_tok = _tokenize(req.required_food_name)
        overlap = sorted(d_tok & r_tok)
        suffix = f" (keyword overlap: {', '.join(overlap[:3])})" if overlap else ""
        return 100.0, f"Exact category match: {d_cat}{suffix}.", False

    # Check compatibility pairs
    compatible_map: Dict[tuple[str, str], Tuple[float, str]] = {
        ("Vegetarian", "Cooked Meals"): (92.0, "Vegetarian dish is highly compatible with Cooked Meals requirement."),
        ("Cooked Meals", "Vegetarian"): (
            90.0 if (_tokenize(f"{donation.food_name} {donation.food_description}") & VEG_KEYWORDS) else 65.0,
            "Cooked meal appears suitable for Vegetarian meals request.",
        ),
        ("Cooked Meals", "Non-Vegetarian"): (78.0, "Cooked meals can fulfill Non-Vegetarian meal requests."),
        ("Non-Vegetarian", "Cooked Meals"): (82.0, "Non-Vegetarian dish satisfies Cooked Meals requirement."),
        ("Bakery", "Snacks"): (80.0, "Bakery items pair well with Snacks demand."),
        ("Snacks", "Bakery"): (75.0, "Snacks are moderately compatible with Bakery requirement."),
        ("Packaged Food", "Snacks"): (78.0, "Sealed packaged food fits Snacks requests."),
        ("Snacks", "Packaged Food"): (72.0, "Snacks may satisfy Packaged Food requests."),
        ("Fruits", "Vegetables"): (65.0, "Fresh produce overlap between Fruits and Vegetables."),
        ("Vegetables", "Fruits"): (65.0, "Fresh produce overlap between Vegetables and Fruits."),
        ("Dairy", "Vegetarian"): (72.0, "Dairy items are compatible with Vegetarian requirements."),
        ("Vegetarian", "Vegetables"): (70.0, "Vegetarian food aligns with Vegetables demand."),
        ("Vegetables", "Vegetarian"): (75.0, "Vegetables fulfill Vegetarian ingredient needs."),
        ("Packaged Food", "Cooked Meals"): (55.0, "Packaged food partially substitutes for Cooked Meals."),
        ("Bakery", "Cooked Meals"): (45.0, "Bakery items offer partial meal coverage."),
        ("Fruits", "Snacks"): (75.0, "Fresh Fruits make healthy Snacks."),
        ("Packaged Food", "Vegetarian"): (68.0, "Packaged food checked for Vegetarian compatibility."),
        ("Dairy", "Snacks"): (60.0, "Dairy items moderately fit Snacks requests."),
    }

    if (d_cat, r_cat) in compatible_map:
        score, reason = compatible_map[(d_cat, r_cat)]
        # Add keyword bonus up to 100
        d_tok = _tokenize(donation.food_name)
        r_tok = _tokenize(req.required_food_name)
        if d_tok & r_tok:
            score = min(100.0, score + 6.0)
            reason += f" Shared terms: {', '.join(sorted(d_tok & r_tok)[:3])}."
        return score, reason, False

    if "Others" in (d_cat, r_cat):
        return 60.0, f"General compatibility between {d_cat} and {r_cat}.", False

    # Cross-category fallback
    d_tok = _tokenize(donation.food_name)
    r_tok = _tokenize(req.required_food_name)
    if d_tok & r_tok:
        return 55.0, f"Different categories ({d_cat} vs {r_cat}), but matching dish keywords.", False

    return 25.0, f"Low category match: donating {d_cat} while NGO requested {r_cat}.", False


def score_quantity(available_kg: float, required_kg: float) -> Tuple[float, str]:
    ratio = available_kg / max(0.01, required_kg)
    pct_cover = min(100.0, ratio * 100.0)
    if 1.0 <= ratio <= 1.25:
        return (
            100.0,
            f"Ideal volume: {available_kg:.1f} kg covers 100% of {required_kg:.1f} kg need ({available_kg - required_kg:.1f} kg buffer).",
        )
    if 0.85 <= ratio < 1.0:
        score = 90.0 + ((ratio - 0.85) / 0.15) * 10.0
        return (
            round(score, 1),
            f"Near-exact match: {available_kg:.1f} kg satisfies {pct_cover:.0f}% of {required_kg:.1f} kg requirement.",
        )
    if 1.25 < ratio <= 2.0:
        score = 100.0 - ((ratio - 1.25) / 0.75) * 20.0
        return (
            round(score, 1),
            f"Surplus exceeds need: {available_kg:.1f} kg vs {required_kg:.1f} kg required ({available_kg - required_kg:.1f} kg extra).",
        )
    if ratio > 2.0:
        score = max(50.0, 80.0 - (ratio - 2.0) * 10.0)
        return (
            round(score, 1),
            f"Large surplus: {available_kg:.1f} kg is {ratio:.1f}× the {required_kg:.1f} kg requirement.",
        )
    if 0.5 <= ratio < 0.85:
        score = 60.0 + ((ratio - 0.5) / 0.35) * 30.0
        return (
            round(score, 1),
            f"Partial match: {available_kg:.1f} kg fulfills {pct_cover:.0f}% of {required_kg:.1f} kg needed.",
        )
    score = max(20.0, (ratio / 0.5) * 60.0)
    return (
        round(score, 1),
        f"Small portion: {available_kg:.1f} kg covers {pct_cover:.0f}% of {required_kg:.1f} kg requirement.",
    )


def score_distance(distance_km: float, max_distance_km: float) -> Tuple[float, str, bool]:
    if distance_km > max_distance_km:
        return (
            0.0,
            f"Out of range: {distance_km:.2f} km exceeds NGO's {max_distance_km:.1f} km maximum distance.",
            True,
        )
    if distance_km <= 2.0:
        return 100.0, f"Very close ({distance_km:.2f} km apart) — minimal transit time.", False
    span = max(0.1, max_distance_km - 2.0)
    score = 100.0 - ((distance_km - 2.0) / span) * 70.0
    score = max(30.0, round(score, 1))
    return score, f"Within service range: {distance_km:.2f} km (max {max_distance_km:.1f} km).", False


def score_freshness(remaining_hours: float, food_condition: str, storage_condition: str) -> Tuple[float, str]:
    if remaining_hours >= 8.0:
        time_score = 100.0
    elif remaining_hours >= 4.0:
        time_score = 75.0 + ((remaining_hours - 4.0) / 4.0) * 25.0
    elif remaining_hours >= 2.0:
        time_score = 50.0 + ((remaining_hours - 2.0) / 2.0) * 25.0
    elif remaining_hours >= 1.0:
        time_score = 30.0 + (remaining_hours - 1.0) * 20.0
    else:
        time_score = max(10.0, remaining_hours * 30.0)

    cond_map = {
        "freshly_cooked": 100.0,
        "packaged_sealed": 100.0,
        "refrigerated": 92.0,
        "room_temp_safe": 78.0,
    }
    storage_map = {
        "hot_held": 100.0,
        "refrigerated": 96.0,
        "ambient_clean": 82.0,
    }
    quality_score = (cond_map.get(food_condition, 50.0) + storage_map.get(storage_condition, 50.0)) / 2.0
    final_score = round(0.70 * time_score + 0.30 * quality_score, 1)
    reason = (
        f"{remaining_hours:.1f}h safe window left; condition '{food_condition.replace('_', ' ')}' "
        f"with '{storage_condition.replace('_', ' ')}' storage."
    )
    return final_score, reason


def score_pickup_feasibility(
    distance_km: float,
    remaining_hours: float,
    deadline_utc,
    required_delivery_utc,
) -> Tuple[float, str]:
    transit_minutes = (distance_km / max(5.0, settings.DEFAULT_AVG_SPEED_KMH)) * 60.0 + settings.DEFAULT_PICKUP_OVERHEAD_MINUTES
    transit_hours = transit_minutes / 60.0
    now = utcnow()
    est_arrival_hours = transit_hours
    hours_until_needed = (required_delivery_utc - now).total_seconds() / 3600.0

    # Does food expire before transit completes?
    if remaining_hours <= transit_hours:
        return (
            15.0,
            f"Tight window: est. transit {transit_minutes:.0f} min exceeds or equals {remaining_hours * 60:.0f} min remaining safe time.",
        )

    safety_margin_hours = remaining_hours - transit_hours
    if required_delivery_utc > deadline_utc:
        gap_h = (required_delivery_utc - deadline_utc).total_seconds() / 3600.0
        if gap_h <= 2.0:
            score = 62.0
            reason = f"Early pickup possible (~{transit_minutes:.0f} min transit), though safe deadline is {gap_h:.1f}h before requested time."
        else:
            score = 38.0
            reason = f"Safe deadline expires {gap_h:.1f}h before your requested delivery time; early pickup required."
        return score, reason

    # Both achievable before safe deadline
    if hours_until_needed >= est_arrival_hours:
        if safety_margin_hours >= 3.0:
            return (
                100.0,
                f"Highly feasible: ~{transit_minutes:.0f} min transit with {safety_margin_hours:.1f}h safety buffer before deadline.",
            )
        if safety_margin_hours >= 1.5:
            return (
                88.0,
                f"Feasible: ~{transit_minutes:.0f} min transit leaves {safety_margin_hours:.1f}h safety margin.",
            )
        return (
            72.0,
            f"Prompt pickup advised: ~{transit_minutes:.0f} min transit leaves {safety_margin_hours * 60:.0f} min buffer.",
        )

    return (
        65.0,
        f"Transit (~{transit_minutes:.0f} min) is tight against requested delivery time, but food stays safe ({safety_margin_hours:.1f}h buffer).",
    )


def match_label_for_score(score: float) -> str:
    if score >= 90.0:
        return "Excellent Match"
    if score >= 75.0:
        return "Good Match"
    if score >= 50.0:
        return "Moderate Match"
    return "Low Match"


def compute_match_pair(donation: Donation, req: FoodRequirement) -> Dict[str, Any]:
    """Compute a transparent, deterministic 5-factor match score for one (donation, requirement) pair."""
    now = utcnow()
    deadline_utc = ensure_utc(donation.safe_consumption_deadline) or now
    req_time_utc = ensure_utc(req.required_delivery_time) or now
    remaining_safe_hours = round((deadline_utc - now).total_seconds() / 3600.0, 2)
    distance_km = haversine_km(donation.latitude, donation.longitude, req.latitude, req.longitude)

    rejection_reasons: list[str] = []

    if donation.status != "available":
        rejection_reasons.append(f"Donation status is '{donation.status}' (not available).")
    if not donation.is_safe_for_donation:
        rejection_reasons.append("Donation did not pass automated food safety screening.")
    if donation.food_condition in {"unsafe", "spoiled"}:
        rejection_reasons.append(f"Unsafe food condition: {donation.food_condition}.")
    if donation.storage_condition == "improper":
        rejection_reasons.append("Improper storage condition.")
    if donation.remaining_quantity_kg <= 0:
        rejection_reasons.append("No remaining quantity available.")
    if remaining_safe_hours < settings.MIN_SAFE_HOURS_FOR_MATCH:
        rejection_reasons.append(
            f"Remaining safe time ({max(0.0, remaining_safe_hours):.2f}h) is below minimum threshold ({settings.MIN_SAFE_HOURS_FOR_MATCH}h)."
        )
    if req.status != "open":
        rejection_reasons.append(f"NGO requirement status is '{req.status}' (not open).")

    cat_score, cat_reason, cat_blocked = score_category(donation, req)
    if cat_blocked:
        rejection_reasons.append(cat_reason)

    qty_score, qty_reason = score_quantity(donation.remaining_quantity_kg, req.required_quantity_kg)

    dist_score, dist_reason, dist_blocked = score_distance(distance_km, req.max_distance_km)
    if dist_blocked:
        rejection_reasons.append(dist_reason)

    fresh_score, fresh_reason = score_freshness(
        max(0.0, remaining_safe_hours), donation.food_condition, donation.storage_condition
    )
    feas_score, feas_reason = score_pickup_feasibility(
        distance_km, max(0.0, remaining_safe_hours), deadline_utc, req_time_utc
    )

    is_eligible = len(rejection_reasons) == 0
    if is_eligible:
        overall = (
            WEIGHTS["category"] * cat_score
            + WEIGHTS["quantity"] * qty_score
            + WEIGHTS["distance"] * dist_score
            + WEIGHTS["freshness"] * fresh_score
            + WEIGHTS["pickup_feasibility"] * feas_score
        )
        overall_score = round(min(100.0, max(0.0, overall)), 1)
    else:
        overall_score = 0.0

    label = match_label_for_score(overall_score)
    if is_eligible:
        explanation = (
            f"{overall_score:.1f}% ({label}) — {cat_reason} {qty_reason} "
            f"{dist_reason} {fresh_reason}"
        )
    else:
        explanation = "Ineligible match: " + " ".join(rejection_reasons)

    return {
        "overall_score": overall_score,
        "match_label": label,
        "category_score": round(cat_score, 1),
        "quantity_score": round(qty_score, 1),
        "distance_score": round(dist_score, 1),
        "freshness_score": round(fresh_score, 1),
        "pickup_feasibility_score": round(feas_score, 1),
        "distance_km": distance_km,
        "remaining_safe_hours": max(0.0, remaining_safe_hours),
        "explanation": explanation,
        "score_breakdown": {
            "weights": WEIGHTS,
            "scores": {
                "category": round(cat_score, 1),
                "quantity": round(qty_score, 1),
                "distance": round(dist_score, 1),
                "freshness": round(fresh_score, 1),
                "pickup_feasibility": round(feas_score, 1),
            },
            "reasons": {
                "category": cat_reason,
                "quantity": qty_reason,
                "distance": dist_reason,
                "freshness": fresh_reason,
                "pickup_feasibility": feas_reason,
            },
            "rejection_reasons": rejection_reasons,
        },
        "is_eligible": is_eligible,
    }


def _upsert_match(db: Session, donation: Donation, req: FoodRequirement, result: Dict[str, Any]) -> MatchResult:
    existing = (
        db.query(MatchResult)
        .filter(MatchResult.donation_id == donation.id, MatchResult.requirement_id == req.id)
        .first()
    )
    if existing:
        for k, v in result.items():
            setattr(existing, k, v)
        return existing

    match = MatchResult(
        donation_id=donation.id,
        requirement_id=req.id,
        ngo_id=req.ngo_id,
        donor_id=donation.donor_id,
        **result,
    )
    db.add(match)
    return match


def expire_stale_donations(db: Session) -> int:
    """Mark overdue 'available' donations as 'expired' and invalidate stale matches/pending requests."""
    now = utcnow()
    stale = (
        db.query(Donation)
        .filter(Donation.status == "available", Donation.safe_consumption_deadline <= now)
        .all()
    )
    if not stale:
        return 0
    stale_ids = [d.id for d in stale]
    for d in stale:
        d.status = "expired"
        d.is_safe_for_donation = False
        d.remaining_quantity_kg = 0.0
        d.safety_notes = "Safe consumption deadline expired automatically."
    db.query(MatchResult).filter(MatchResult.donation_id.in_(stale_ids)).update(
        {"is_eligible": False}, synchronize_session=False
    )
    db.query(DonationRequest).filter(
        DonationRequest.donation_id.in_(stale_ids),
        DonationRequest.status == "pending",
    ).update({"status": "cancelled", "responded_at": now}, synchronize_session=False)
    db.flush()
    return len(stale)


def recalculate_matches_for_donation(db: Session, donation: Donation) -> Tuple[int, int]:
    """Recalculate match scores for a single donation against all open NGO requirements."""
    reqs = (
        db.query(FoodRequirement)
        .options(joinedload(FoodRequirement.ngo).joinedload(User.ngo_profile))
        .filter(FoodRequirement.status == "open")
        .all()
    )
    total = 0
    eligible = 0
    for req in reqs:
        result = compute_match_pair(donation, req)
        _upsert_match(db, donation, req, result)
        total += 1
        if result["is_eligible"]:
            eligible += 1
    db.flush()
    return total, eligible


def recalculate_matches_for_requirement(db: Session, req: FoodRequirement) -> Tuple[int, int]:
    """Recalculate match scores for a single NGO requirement against all available donations."""
    expire_stale_donations(db)
    donations = (
        db.query(Donation)
        .filter(Donation.status == "available", Donation.is_safe_for_donation.is_(True))
        .all()
    )
    total = 0
    eligible = 0
    for donation in donations:
        result = compute_match_pair(donation, req)
        _upsert_match(db, donation, req, result)
        total += 1
        if result["is_eligible"]:
            eligible += 1
    db.flush()
    return total, eligible


def recalculate_all_matches(db: Session) -> Tuple[int, int]:
    """Recalculate every active (donation, requirement) pair and invalidate stale matches."""
    expire_stale_donations(db)
    donations = db.query(Donation).filter(Donation.status == "available").all()
    reqs = db.query(FoodRequirement).filter(FoodRequirement.status == "open").all()

    active_donation_ids = {d.id for d in donations}
    active_req_ids = {r.id for r in reqs}

    # Mark existing matches referencing closed donations/requirements ineligible
    all_matches = db.query(MatchResult).all()
    for m in all_matches:
        if m.donation_id not in active_donation_ids or m.requirement_id not in active_req_ids:
            if m.is_eligible:
                m.is_eligible = False

    total = 0
    eligible = 0
    for d in donations:
        for r in reqs:
            result = compute_match_pair(d, r)
            _upsert_match(db, d, r, result)
            total += 1
            if result["is_eligible"]:
                eligible += 1
    db.flush()
    return total, eligible
