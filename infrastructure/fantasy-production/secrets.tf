# Secret Manager containers only — operators populate secret versions out of band so no credential
# ever enters Git or OpenTofu state.

locals {
  secret_definitions = {
    database_url = {
      id          = "${local.name_prefix}-database-url"
      description = "Application PostgreSQL connection string for statly_app over Cloud SQL Auth Proxy."
    }
    direct_database_url = {
      id          = "${local.name_prefix}-direct-database-url"
      description = "Direct PostgreSQL migration connection string for statly_migrate. Never bound to runtime workloads."
    }
    redis_url = {
      id          = "${local.name_prefix}-redis-url"
      description = "TLS Redis connection string (Redis Cloud Sydney or VPC Memorystore)."
    }
    firebase_admin_sa = {
      id          = "${local.name_prefix}-firebase-admin-sa"
      description = "Base64-encoded Firebase Admin service-account JSON for Auth verification and compatibility reads."
    }
    cron_secret = {
      id          = "${local.name_prefix}-cron-secret"
      description = "Shared bearer fallback secret for manual or operator calls to /api/cron/*."
    }
    admin_secret = {
      id          = "${local.name_prefix}-admin-secret"
      description = "Operator control-plane secret required by /api/admin/*."
    }
    sentry_dsn = {
      id          = "${local.name_prefix}-sentry-dsn"
      description = "Sentry DSN shared by web, Socket.IO, and draft worker processes."
    }
    resend_api_key = {
      id          = "${local.name_prefix}-resend-api-key"
      description = "Resend transactional email API key for fantasy notifications."
    }
  }
}

resource "google_secret_manager_secret" "fantasy" {
  for_each = local.secret_definitions

  project   = var.gcp_project_id
  secret_id = each.value.id

  replication {
    user_managed {
      replicas {
        location = var.gcp_region
      }
    }
  }

  depends_on = [google_project_service.required]
}
