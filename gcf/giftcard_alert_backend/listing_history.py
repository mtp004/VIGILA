import os
from datetime import datetime
from google.cloud import bigquery
from giftcard_catalog import normalize_url

LISTINGS_TABLE = os.environ.get("BQ_LISTINGS_TABLE", "vigila-d6c82.vigila.giftcard_listings")


def build_listing_rows(scraped_results: list[dict], url_to_brand: dict[str, str],
                       run_id: str, run_ts: datetime) -> list[dict]:
    """
    Build one BigQuery row per listing from the successful scrapes.

    Links that aren't in the catalog are skipped.

    Args:
        scraped_results: Results from run_orchestrator.
        url_to_brand: {normalized URL: brandKey} from the catalog.
        run_id: This run's id.
        run_ts: When this run started.

    Returns:
        Rows for the giftcard_listings table.
    """
    rows = []
    for res in scraped_results:
        if res["website"] == "unknown":
            continue
        brand = url_to_brand.get(normalize_url(res["url"]))
        if brand is None:
            continue
        # Failed scrapes return no discounts, so they contribute no rows
        for card in res["discounts"]:
            rows.append({
                "run_id": run_id,
                "run_ts": run_ts.isoformat(),
                "platform": res["website"],
                "brand": brand,
                "face_value": float(card["face_value"]),
                "discount": float(card["discount_pct"]),
            })
    return rows


def write_listing_rows(rows: list[dict]) -> dict | None:
    """
    Append rows to the listings table in a single load job.

    Args:
        rows: Rows from build_listing_rows.

    Returns:
        None on success, else {message, row_count}.
    """
    if not rows:
        return None
    try:
        client = bigquery.Client()
        job_config = bigquery.LoadJobConfig(
            write_disposition=bigquery.WriteDisposition.WRITE_APPEND,
            # Never auto-create: the table's partitioning and expiry come from bigquery_schema.sql
            create_disposition=bigquery.CreateDisposition.CREATE_NEVER,
        )
        client.load_table_from_json(rows, LISTINGS_TABLE, job_config=job_config).result()
        print(f"[bigquery] Wrote {len(rows)} listing rows to {LISTINGS_TABLE}")
        return None
    except Exception as e:
        print(f"[bigquery] Failed to write {len(rows)} listing rows: {e}")
        return {"message": str(e), "row_count": len(rows)}
