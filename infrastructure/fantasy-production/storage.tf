# Private Google Cloud Storage bucket holding owner-approved immutable AFL trade story JSON bundles
# (`afl-trade-story-bundles/<sha256>.json`) served on statly.com.au via statly-fantasy-web.

resource "google_storage_bucket" "trade_bundles" {
  project                     = var.gcp_project_id
  name                        = "${var.gcp_project_id}-trade-bundles"
  location                    = upper(var.cloud_run_region)
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = false

  depends_on = [google_project_service.required]
}

resource "google_storage_bucket_iam_member" "web_trade_bundles" {
  bucket = google_storage_bucket.trade_bundles.name
  role   = "roles/storage.objectAdmin"
  member = "serviceAccount:${google_service_account.workload["web"].email}"
}
