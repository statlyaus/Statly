resource "google_sql_database_instance" "fantasy" {
  project             = var.gcp_project_id
  name                = "${local.name_prefix}-pg16"
  database_version    = "POSTGRES_16"
  region              = var.gcp_region
  deletion_protection = var.database_deletion_protection

  settings {
    edition           = "ENTERPRISE"
    tier              = var.database_tier
    availability_type = "ZONAL"
    disk_type         = "PD_SSD"
    disk_size         = var.database_disk_size_gb
    disk_autoresize   = true

    # Google refuses to delete the instance while this is on. deletion_protection above only stops OpenTofu.
    deletion_protection_enabled = true

    backup_configuration {
      enabled                        = true
      start_time                     = "17:00" # 03:00–04:00 Melbourne time
      point_in_time_recovery_enabled = true
      transaction_log_retention_days = 7

      backup_retention_settings {
        retained_backups = var.database_backup_retention_days
        retention_unit   = "COUNT"
      }
    }

    ip_configuration {
      ipv4_enabled = true
      ssl_mode     = "ENCRYPTED_ONLY"
    }

    database_flags {
      name  = "max_connections"
      value = tostring(var.database_max_connections)
    }

    database_flags {
      name  = "log_min_duration_statement"
      value = "1000"
    }

    insights_config {
      query_insights_enabled  = true
      query_plans_per_minute  = 5
      query_string_length     = 1024
      record_application_tags = true
    }

    maintenance_window {
      day          = 2 # Tuesday (quiet AFL day)
      hour         = 17
      update_track = "stable"
    }
  }

  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.required]
}

resource "google_sql_database" "fantasy" {
  project  = var.gcp_project_id
  instance = google_sql_database_instance.fantasy.name
  name     = "statly_fantasy"
}

# Dedicated non-superuser application and migration accounts. Passwords are set out of band by the
# operator and stored only in Secret Manager (never in Git or OpenTofu state).
resource "google_sql_user" "app" {
  project         = var.gcp_project_id
  instance        = google_sql_database_instance.fantasy.name
  name            = "statly_app"
  deletion_policy = "ABANDON"

  lifecycle {
    ignore_changes = [password]
  }
}

resource "google_sql_user" "migrate" {
  project         = var.gcp_project_id
  instance        = google_sql_database_instance.fantasy.name
  name            = "statly_migrate"
  deletion_policy = "ABANDON"

  lifecycle {
    ignore_changes = [password]
  }
}
