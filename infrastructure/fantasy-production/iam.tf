# Dedicated, least-privilege service accounts per workload.
# Separation of privilege: statly-fantasy-direct-database-url (migrations) is intentionally bound
# to zero runtime service accounts.

locals {
  runtime_service_accounts = {
    web = {
      account_id   = "statly-fantasy-web"
      display_name = "Statly Fantasy Web (Cloud Run)"
      description  = "Serves Next.js pages and API routes; connects to Cloud SQL as statly_app."
      cloudsql     = true
      secrets = [
        "database_url",
        "redis_url",
        "firebase_admin_sa",
        "cron_secret",
        "admin_secret",
        "sentry_dsn",
        "resend_api_key",
      ]
    }
    socket = {
      account_id   = "statly-fantasy-socket"
      display_name = "Statly Fantasy Socket.IO (Cloud Run)"
      description  = "Owns realtime draft, trade, and social rooms; reads outbox from Cloud SQL."
      cloudsql     = true
      secrets = [
        "database_url",
        "redis_url",
        "firebase_admin_sa",
        "sentry_dsn",
      ]
    }
    draft_worker = {
      account_id   = "statly-fantasy-worker"
      display_name = "Statly Fantasy Draft Worker (Cloud Run)"
      description  = "Executes BullMQ draft timers and startup/periodic clock reconciliation."
      cloudsql     = true
      secrets = [
        "database_url",
        "redis_url",
        "sentry_dsn",
      ]
    }
    etl = {
      account_id   = "statly-fantasy-etl"
      display_name = "Statly Fantasy ETL (Cloud Run Job)"
      description  = "Runs Footywire/fitzRoy fixture, stats, and AFL match result ingestion."
      cloudsql     = true
      secrets = [
        "database_url",
      ]
    }
    scheduler = {
      account_id   = "statly-fantasy-scheduler"
      display_name = "Statly Fantasy Scheduler"
      description  = "Triggers bounded cron routes via OIDC and launches the statly-etl Cloud Run Job."
      cloudsql     = false
      secrets      = []
    }
  }

  secret_bindings = merge([
    for workload, cfg in local.runtime_service_accounts : {
      for secret_key in cfg.secrets :
      "${workload}:${secret_key}" => {
        workload   = workload
        secret_key = secret_key
      }
    }
  ]...)
}

resource "google_service_account" "workload" {
  for_each = local.runtime_service_accounts

  project      = var.gcp_project_id
  account_id   = each.value.account_id
  display_name = each.value.display_name
  description  = each.value.description

  depends_on = [google_project_service.required]
}

resource "google_project_iam_member" "cloudsql_client" {
  for_each = {
    for workload, cfg in local.runtime_service_accounts : workload => cfg
    if cfg.cloudsql
  }

  project = var.gcp_project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.workload[each.key].email}"
}

resource "google_secret_manager_secret_iam_member" "workload_secret_access" {
  for_each = local.secret_bindings

  project   = var.gcp_project_id
  secret_id = google_secret_manager_secret.fantasy[each.value.secret_key].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.workload[each.value.workload].email}"
}

# Cloud Scheduler may execute only the bounded statly-etl Cloud Run Job.
resource "google_cloud_run_v2_job_iam_member" "scheduler_invokes_etl" {
  project  = var.gcp_project_id
  location = var.gcp_region
  name     = google_cloud_run_v2_job.etl.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.workload["scheduler"].email}"
}

# The web service may start the draft worker job, and nothing else: run.invoker on this one job
# cannot change its image, command or settings, and cannot start any other job.
resource "google_cloud_run_v2_job_iam_member" "web_starts_draft_worker" {
  project  = var.gcp_project_id
  location = var.gcp_region
  name     = google_cloud_run_v2_job.draft_worker.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.workload["web"].email}"
}
