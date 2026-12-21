"""Firestore client, set up on first use so importing a module never connects to Firebase.
Edit gcf/shared/firebase_db.py, then run gcf/sync_shared.sh to copy it into each backend."""
import firebase_admin
from firebase_admin import firestore

_db = None
BATCH_LIMIT = 500  # most writes one Firestore batch allows


def get_db():
    global _db
    if _db is None:
        if not firebase_admin._apps:
            firebase_admin.initialize_app()
        _db = firestore.client()
    return _db


def commit_in_chunks(db, updates: list, size: int = BATCH_LIMIT) -> None:
    """
    Apply Firestore updates in batches.

    Args:
        db: Firestore client.
        updates: (doc_ref, fields) pairs.
        size: Most writes per batch.
    """
    for start in range(0, len(updates), size):
        batch = db.batch()
        for doc_ref, fields in updates[start:start + size]:
            batch.update(doc_ref, fields)
        batch.commit()
