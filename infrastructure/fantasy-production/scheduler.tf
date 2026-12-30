# Cloud Scheduler triggers for all 11 fantasy cron routes + AFL game-window ETL executions.
# All jobs default to paused = true until post-deploy smoke checks pass. enable_schedules turns on the
# cron routes and enable_etl_schedule the ETL, so one can run without the other.
# Authentication uses short-lived Google OIDC ID tokens minted for statly-fantasy-scheduler — zero
# static CRON_SECRET values ever enter OpenTofu state.

locals {
  cron_jobs = {
    waivers = {
      path        = "/api/cron/waivers"
      schedule    = "0 * * * *"
      time_zone   = "UTC"
      description = "Hourly waiver tick settling claims due by the latest 6 am Melbourne run."
    }
    scoring = {
      path        = "/api/cron/scoring"
      schedule    = "0 * * * *"
      time_zone   = "UTC"
      description = "Hourly matchup scoring and round finalization across active leagues."
    }
    trades = {
      path        = "/api/cron/trades"
      schedule    = "*/5 * * * *"
      time_zone   = "UTC"
      description = "Every 5 minutes: expire due offers and finalize due veto/commissioner reviews."
    }
    bloodsucker = {
      path        = "/api/cron/bloodsucker"
      schedule    = "*/5 * * * *"
      time_zone   = "UTC"
      description = "Every 5 minutes: close exclusive Bloodsucker windows and run overdue auto-bites."
    }
    afl_results = {
      path        = "/api/cron/afl-results"
      schedule    = "35 * * * *"
      time_zone   = "UTC"
      description = "Hourly check alerting Sentry when an AFL match result is missing 6h after full time; also stores a decided Gauntlet's result."
    }
    injuries = {
      path        = "/api/cron/injuries"
      schedule    = "0 */6 * * *"
      time_zone   = "UTC"
      description = "Every 6 hours (1 Jan - 7 Oct Melbourne): snapshot the Footywire AFL injury list."
    }
    reminders = {
      path        = "/api/cron/reminders"
      schedule    = "0 * * * *"
      time_zone   = "UTC"
      description = "Hourly check posting 24h and 2h draft reminders."
    }
    draft_worker = {
      path        = "/api/cron/draft-worker"
      schedule    = "*/5 * * * *"
      time_zone   = "UTC"
      description = "Every 5 minutes: start the draft worker job when a draft is live or about to start."
    }
    notifications_email = {
      path        = "/api/cron/notifications/email"
      schedule    = "*/5 * * * *"
      time_zone   = "UTC"
      description = "Every 5 minutes: send queued league emails through Resend."
    }
    daily = {
      path        = "/api/cron/daily"
      schedule    = "0 23 * * *"
      time_zone   = "UTC"
      description = "Daily maintenance and trade outbox retention pruning."
    }
    prune_lobby = {
      path        = "/api/cron/prune-lobby"
      schedule    = "30 17 * * *"
      time_zone   = "UTC"
      description = "Daily pruning of LobbyActivity rows older than LOBBY_ACTIVITY_RETENTION_DAYS."
    }
  }
}

resource "google_cloud_scheduler_job" "cron" {
  for_each = local.cron_jobs

  project          = var.gcp_project_id
  region           = var.scheduler_region
  name             = "${local.name_prefix}-cron-${replace(each.key, "_", "-")}"
  description      = each.value.description
  schedule         = each.value.schedule
  time_zone        = each.value.time_zone
  attempt_deadline = "320s"
  paused           = !var.enable_schedules

  http_target {
    http_method = "POST"
    uri         = "${var.app_origin}${each.value.path}"

    oidc_token {
      service_account_email = google_service_account.workload["scheduler"].email
      audience              = var.app_origin
    }
  }

  retry_config {
    retry_count = 1
  }

  depends_on = [
    google_project_service.required,
    google_cloud_run_v2_service.web,
  ]
}

# Launch the statly-etl Cloud Run Job during AFL match windows (Thu-Mon Melbourne) instead of
# running a container 24/7. Each execution stops itself early when no game is on, else after 6 hours;
# the evening one stays until the last night game's stats window closes (11 hours at most). Monday is
# in the list for public-holiday games (Easter Monday, King's Birthday). Round 1 of 2027 opens on a
# Wednesday, the only one in the published rounds, so it gets one dated run rather than a weekly one.
locals {
  etl_schedules = {
    match_windows = {
      name        = "statly-etl-match-windows"
      description = "Triggers statly-etl at 12:00 and 18:00 on AFL match days (Thu-Mon Melbourne)."
      schedule    = "0 12,18 * * 1,4,5,6,0"
    }
    # Remove after the 2027 season opens, or it runs again every 17 March.
    opening_night = {
      name        = "statly-etl-opening-night"
      description = "Triggers statly-etl at 18:00 on Wednesday 17 March 2027, the opening game of Round 1."
      schedule    = "0 18 17 3 *"
    }
  }
}

moved {
  from = google_cloud_scheduler_job.etl_match_windows
  to   = google_cloud_scheduler_job.etl["match_windows"]
}

resource "google_cloud_scheduler_job" "etl" {
  for_each = local.etl_schedules

  project          = var.gcp_project_id
  region           = var.scheduler_region
  name             = each.value.name
  description      = each.value.description
  schedule         = each.value.schedule
  time_zone        = "Australia/Melbourne"
  attempt_deadline = "180s"
  paused           = !var.enable_etl_schedule

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.gcp_project_id}/locations/${var.gcp_region}/jobs/${google_cloud_run_v2_job.etl.name}:run"

    oauth_token {
      service_account_email = google_service_account.workload["scheduler"].email
      scope                 = "https://www.googleapis.com/auth/cloud-platform"
    }
  }

  depends_on = [
    google_project_service.required,
    google_cloud_run_v2_job.etl,
    google_cloud_run_v2_job_iam_member.scheduler_invokes_etl,
  ]
}
