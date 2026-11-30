"""Database-backed merchant reputation lookup.

This module deliberately does not assign risk from a built-in merchant list.
Merchant reputation must come from records collected and reviewed by the
application database.
"""

from database import get_db_connection


def verify_merchant(merchant_name: str) -> dict:
    """Return observed merchant reputation without inventing a risk score."""
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT is_verified, risk_score, fraud_count, transaction_count
                    FROM merchant_reputation
                    WHERE LOWER(merchant_name) = LOWER(%s)
                    """,
                    (merchant_name,),
                )
                row = cursor.fetchone()
    except Exception as error:
        return {"found": False, "source": "database_unavailable", "error": str(error)}

    if row is None:
        return {"found": False, "source": "database"}

    return {
        "found": True,
        "source": "database",
        "is_verified": bool(row[0]),
        "merchant_risk_score": float(row[1]) if row[1] is not None else None,
        "fraud_count": int(row[2] or 0),
        "transaction_count": int(row[3] or 0),
    }
