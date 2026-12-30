# Cloud Run workloads for Statly AFL Fantasy.
# Connection budget (with database_max_connections = 50 on db-f1-micro):
#   web (max 2 x 5)         = 10 for each city in web_regions
#   socket (max 2 x 5)      = 10
#   draft_worker (1 x 5)    =  5
#   etl job (1 x 3)         =  3
#   migrations / admin      =  5
#   reserved headroom       = 17 (total 50), or 7 while the web service runs in two cities

# One copy per city in web_regions. Firebase Hosting sends visitors to one of them, and the
# "Fantasy website city" workflow chooses which. The others scale to zero.
resource "google_cloud_run_v2_service" "web" {
  for_each = var.web_regions

  project  = var.gcp_project_id
  name     = "${local.name_prefix}-web"
  location = each.value
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.workload["web"].email
    timeout         = "60s"

    scaling {
      min_instance_count = 0
      max_instance_count = var.web_max_instances
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.fantasy.connection_name]
      }
    }

    containers {
      image = var.web_image

      ports {
        container_port = 3000
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "1Gi"
        }
        cpu_idle = true
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "STATLY_TRADES_ONLY"
        value = "false"
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.gcp_project_id
      }
      env {
        name  = "NEXT_PUBLIC_APP_ORIGIN"
        value = var.app_origin
      }
      env {
        name  = "NEXT_PUBLIC_API_BASE_URL"
        value = var.app_origin
      }
      env {
        name  = "NEXT_PUBLIC_SOCKET_URL"
        value = var.socket_origin
      }
      env {
        name  = "PRISMA_CONNECTION_LIMIT"
        value = "5"
      }
      env {
        name  = "CRON_SCHEDULER_SERVICE_ACCOUNT"
        value = google_service_account.workload["scheduler"].email
      }
      env {
        name  = "CRON_OIDC_AUDIENCE"
        value = var.app_origin
      }
      env {
        name  = "NEXT_PUBLIC_STATLY_ENABLE_BLOODSUCKER"
        value = "true"
      }
      env {
        name  = "SENTRY_CRON_MONITORS_DISABLED"
        value = "true"
      }
      env {
        name  = "DRAFT_WORKER_JOB"
        value = google_cloud_run_v2_job.draft_worker.id
      }
      env {
        name  = "RATE_LIMIT_TRUSTED_PROXY_COUNT"
        value = "2"
      }
      env {
        name  = "AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET"
        value = google_storage_bucket.trade_bundles.name
      }
      env {
        name  = "AFL_TRADE_STORY_PUBLIC_ENABLED"
        value = var.afl_trade_story_public_enabled ? "true" : "false"
      }
      env {
        name  = "AFL_TRADE_STORY_PUBLIC_BUNDLE_ID"
        value = var.afl_trade_story_public_bundle_id
      }

      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["database_url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "REDIS_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["redis_url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "FIREBASE_SERVICE_ACCOUNT_JSON_BASE64"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["firebase_admin_sa"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "CRON_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["cron_secret"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "ADMIN_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["admin_secret"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "SENTRY_DSN"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["sentry_dsn"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "RESEND_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["resend_api_key"].secret_id
            version = "latest"
          }
        }
      }

      startup_probe {
        http_get {
          path = "/api/ping"
        }
        initial_delay_seconds = 5
        period_seconds        = 5
        failure_threshold     = 10
      }

      liveness_probe {
        http_get {
          path = "/api/ping"
        }
        period_seconds    = 30
        failure_threshold = 3
      }
    }
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.cloudsql_client,
    google_secret_manager_secret_iam_member.workload_secret_access,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  for_each = var.web_regions

  project  = var.gcp_project_id
  location = each.value
  name     = google_cloud_run_v2_service.web[each.value].name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# Without these an apply would delete the live Sydney service and create it again.
moved {
  from = google_cloud_run_v2_service.web
  to   = google_cloud_run_v2_service.web["australia-southeast1"]
}

moved {
  from = google_cloud_run_v2_service_iam_member.web_public
  to   = google_cloud_run_v2_service_iam_member.web_public["australia-southeast1"]
}

resource "google_cloud_run_v2_service" "socket" {
  project  = var.gcp_project_id
  name     = "${local.name_prefix}-socket"
  location = var.cloud_run_region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account  = google_service_account.workload["socket"].email
    session_affinity = true
    timeout          = "3600s"

    scaling {
      min_instance_count = 0
      max_instance_count = var.socket_max_instances
    }

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.fantasy.connection_name]
      }
    }

    containers {
      image = var.socket_image

      ports {
        container_port = 3002
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = false
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "GOOGLE_CLOUD_PROJECT"
        value = var.gcp_project_id
      }
      env {
        name  = "SOCKET_IO_CORS_ORIGINS"
        value = var.app_origin
      }
      env {
        name  = "PRISMA_CONNECTION_LIMIT"
        value = "5"
      }
      env {
        name  = "SENTRY_ENVIRONMENT"
        value = "production"
      }

      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["database_url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "REDIS_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["redis_url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "FIREBASE_SERVICE_ACCOUNT_JSON_BASE64"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["firebase_admin_sa"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "SENTRY_DSN"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["sentry_dsn"].secret_id
            version = "latest"
          }
        }
      }

      startup_probe {
        http_get {
          path = "/health"
        }
        initial_delay_seconds = 5
        period_seconds        = 5
        failure_threshold     = 10
      }

      liveness_probe {
        http_get {
          path = "/health"
        }
        period_seconds    = 30
        failure_threshold = 3
      }
    }
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.cloudsql_client,
    google_secret_manager_secret_iam_member.workload_secret_access,
  ]
}

resource "google_cloud_run_v2_service_iam_member" "socket_public" {
  project  = var.gcp_project_id
  location = var.cloud_run_region
  name     = google_cloud_run_v2_service.socket.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# The same worker as an always-on pool, kept at 0 as the switch to use by hand if the job fails.
resource "google_cloud_run_v2_worker_pool" "draft_worker" {
  provider = google-beta
  project  = var.gcp_project_id
  name     = "${local.name_prefix}-draft-worker"
  location = var.gcp_region

  scaling {
    scaling_mode          = "MANUAL"
    manual_instance_count = var.worker_instance_count
  }

  template {
    service_account = google_service_account.workload["draft_worker"].email

    volumes {
      name = "cloudsql"
      cloud_sql_instance {
        instances = [google_sql_database_instance.fantasy.connection_name]
      }
    }

    containers {
      image = var.worker_image

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      volume_mounts {
        name       = "cloudsql"
        mount_path = "/cloudsql"
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }
      env {
        name  = "PRISMA_CONNECTION_LIMIT"
        value = "5"
      }
      env {
        name  = "SENTRY_ENVIRONMENT"
        value = "production"
      }

      env {
        name = "DATABASE_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["database_url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "REDIS_URL"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["redis_url"].secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "SENTRY_DSN"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.fantasy["sentry_dsn"].secret_id
            version = "latest"
          }
        }
      }
    }
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.cloudsql_client,
    google_secret_manager_secret_iam_member.workload_secret_access,
  ]
}

# The draft worker as a job, so it costs money only while a draft needs it. /api/cron/draft-worker
# starts it 15 minutes before a scheduled draft (and Start and Resume at once), and it stops itself
# 10 minutes after the last draft that needs it (src/server/draft/draftWorkerSwitch.ts).
resource "google_cloud_run_v2_job" "draft_worker" {
  project  = var.gcp_project_id
  name     = "${local.name_prefix}-draft-worker-job"
  location = var.gcp_region

  template {
    task_count = 1

    template {
      service_account = google_service_account.workload["draft_worker"].email
      max_retries     = 1
      timeout         = "86400s" # A backstop for a worker that never goes idle.

      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [google_sql_database_instance.fantasy.connection_name]
        }
      }

      containers {
        image = var.worker_image

        resources {
          limits = {
            cpu    = "1"
            memory = "512Mi"
          }
        }

        volume_mounts {
          name       = "cloudsql"
          mount_path = "/cloudsql"
        }

        env {
          name  = "NODE_ENV"
          value = "production"
        }
        env {
          name  = "DRAFT_WORKER_EXIT_WHEN_IDLE"
          value = "true"
        }
        env {
          name  = "PRISMA_CONNECTION_LIMIT"
          value = "5"
        }
        env {
          name  = "SENTRY_ENVIRONMENT"
          value = "production"
        }

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.fantasy["database_url"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "REDIS_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.fantasy["redis_url"].secret_id
              version = "latest"
            }
          }
        }
        env {
          name = "SENTRY_DSN"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.fantasy["sentry_dsn"].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.cloudsql_client,
    google_secret_manager_secret_iam_member.workload_secret_access,
  ]
}

# Bounded Cloud Run Job for AFL Footywire/fitzRoy ETL. Runs only during scheduled AFL game windows
# rather than idling 24/7, keeping GCP credit burn low.
resource "google_cloud_run_v2_job" "etl" {
  project  = var.gcp_project_id
  name     = "statly-etl"
  location = var.gcp_region

  template {
    task_count = 1

    template {
      service_account = google_service_account.workload["etl"].email
      max_retries     = 1
      timeout         = "43200s" # The run stops itself within 11 hours (etl/liveGuard.ts)

      volumes {
        name = "cloudsql"
        cloud_sql_instance {
          instances = [google_sql_database_instance.fantasy.connection_name]
        }
      }

      containers {
        image = var.etl_image

        resources {
          limits = {
            cpu    = "1"
            memory = "1Gi"
          }
        }

        volume_mounts {
          name       = "cloudsql"
          mount_path = "/cloudsql"
        }

        env {
          name  = "NODE_ENV"
          value = "production"
        }
        env {
          name  = "GOOGLE_CLOUD_PROJECT"
          value = var.gcp_project_id
        }
        # Squiggle asks for a contact email with every request. Empty keeps live scores off.
        env {
          name  = "SQUIGGLE_CONTACT_EMAIL"
          value = var.squiggle_contact_email
        }
        env {
          name  = "AFL_LIVE_STATS"
          value = var.enable_afl_live_stats ? "on" : "off"
        }

        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.fantasy["database_url"].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  depends_on = [
    google_project_service.required,
    google_project_iam_member.cloudsql_client,
    google_secret_manager_secret_iam_member.workload_secret_access,
  ]
}
