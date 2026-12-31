variable "gcp_project_id" {
  description = "Google Cloud project ID owning the production Statly AFL Fantasy stack."
  type        = string
  default     = "statly-4cbed"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.gcp_project_id))
    error_message = "gcp_project_id must be a valid Google Cloud project ID."
  }
}

variable "gcp_region" {
  description = "Australian Google Cloud region for Cloud Run, Cloud SQL, and Artifact Registry."
  type        = string
  default     = "australia-southeast2"

  validation {
    condition     = contains(["australia-southeast1", "australia-southeast2"], var.gcp_region)
    error_message = "Production fantasy workloads must stay in australia-southeast1 (Sydney) or australia-southeast2 (Melbourne)."
  }
}

variable "scheduler_region" {
  description = "Google Cloud Scheduler region (Cloud Scheduler is hosted in australia-southeast1 in Australia; australia-southeast2 is not a supported Scheduler location)."
  type        = string
  default     = "australia-southeast1"

  validation {
    condition     = var.scheduler_region == "australia-southeast1"
    error_message = "Cloud Scheduler in Australia must use australia-southeast1 (Sydney)."
  }
}

variable "web_regions" {
  description = "Regions that hold a copy of the web service. Keep WEB_REGIONS in deploy-fantasy-gcp.yml the same. Never remove the region Firebase Hosting is sending visitors to."
  type        = set(string)
  default     = ["australia-southeast1", "australia-southeast2"]

  validation {
    condition = length(var.web_regions) > 0 && alltrue([
      for region in var.web_regions : contains(["australia-southeast1", "australia-southeast2"], region)
    ])
    error_message = "web_regions must name australia-southeast1 (Sydney), australia-southeast2 (Melbourne) or both."
  }
}

variable "cloud_run_region" {
  description = "Region of the socket service and the trade bundle bucket. Defaults to australia-southeast1 (Sydney), beside Redis Cloud. Changing it deletes and recreates both; use web_regions for the web service."
  type        = string
  default     = "australia-southeast1"

  validation {
    condition     = contains(["australia-southeast1", "australia-southeast2"], var.cloud_run_region)
    error_message = "cloud_run_region must be australia-southeast1 (Sydney) or australia-southeast2 (Melbourne)."
  }
}

variable "billing_account_id" {
  description = "Optional Google Cloud Billing account ID (XXXXXX-XXXXXX-XXXXXX) for the free monthly credit-guard budget alert."
  type        = string
  default     = null
  nullable    = true

  validation {
    condition = (
      var.billing_account_id == null ||
      can(regex("^[A-Z0-9]{6}-[A-Z0-9]{6}-[A-Z0-9]{6}$", var.billing_account_id))
    )
    error_message = "billing_account_id must be null or match XXXXXX-XXXXXX-XXXXXX."
  }
}

variable "monthly_budget_usd" {
  description = "Monthly GCP billing alert ceiling. Billed in AUD despite the variable's name; the default is the live value."
  type        = number
  default     = 60

  validation {
    condition     = var.monthly_budget_usd >= 10 && var.monthly_budget_usd <= 200
    error_message = "monthly_budget_usd must be between 10 and 200 (AUD)."
  }
}

variable "app_origin" {
  description = "Canonical HTTPS origin for the Fantasy Next.js web application."
  type        = string
  default     = "https://fantasy.statly.com.au"

  validation {
    condition     = can(regex("^https://[a-z0-9.-]+$", var.app_origin))
    error_message = "app_origin must be an HTTPS origin with no trailing slash."
  }
}

variable "socket_origin" {
  description = "Canonical HTTPS/WSS origin for the Socket.IO realtime service."
  type        = string
  default     = "https://statly-fantasy-socket-rc25df2tfa-ts.a.run.app"

  validation {
    condition     = can(regex("^https://[a-z0-9.-]+$", var.socket_origin))
    error_message = "socket_origin must be an HTTPS origin with no trailing slash."
  }
}

variable "database_tier" {
  description = "Cloud SQL PostgreSQL 16 machine tier. db-f1-micro fits cleanly inside the $40/mo Ultra 5x credit; scale up as leagues grow."
  type        = string
  default     = "db-f1-micro"

  validation {
    condition     = startswith(var.database_tier, "db-")
    error_message = "database_tier must be a valid Cloud SQL machine tier starting with db-."
  }
}

variable "database_disk_size_gb" {
  description = "Initial SSD disk size in GiB for Cloud SQL PostgreSQL 16 (autoresize remains enabled)."
  type        = number
  default     = 10

  validation {
    condition     = var.database_disk_size_gb >= 10 && var.database_disk_size_gb <= 500
    error_message = "database_disk_size_gb must be between 10 and 500 GiB."
  }
}

variable "database_backup_retention_days" {
  description = "Number of daily automated Cloud SQL backups retained alongside 7-day PITR logs."
  type        = number
  default     = 7

  validation {
    condition     = var.database_backup_retention_days >= 7 && var.database_backup_retention_days <= 35
    error_message = "database_backup_retention_days must be between 7 and 35 days."
  }
}

variable "database_max_connections" {
  description = "PostgreSQL max_connections flag budgeted across web, socket, draft worker, ETL, and admin migrations."
  type        = number
  default     = 50

  validation {
    condition     = var.database_max_connections >= 25 && var.database_max_connections <= 500
    error_message = "database_max_connections must be between 25 and 500."
  }
}

variable "database_deletion_protection" {
  description = "Prevent accidental deletion of the production Cloud SQL instance."
  type        = bool
  default     = true

  validation {
    condition     = var.database_deletion_protection == true
    error_message = "Production Cloud SQL deletion protection must remain enabled."
  }
}

variable "use_gcp_memorystore" {
  description = "Provision a VPC-private GCP Memorystore Redis instance (~$35-40/mo). Leave false on Ultra 5x to use external Redis Cloud Free/$5 via Secret Manager."
  type        = bool
  default     = false
}

variable "memorystore_memory_size_gb" {
  description = "Memorystore Redis size in GiB when use_gcp_memorystore is true."
  type        = number
  default     = 1

  validation {
    condition     = var.memorystore_memory_size_gb >= 1 && var.memorystore_memory_size_gb <= 16
    error_message = "memorystore_memory_size_gb must be between 1 and 16 GiB."
  }
}

variable "web_image" {
  description = "Pinned Artifact Registry container image digest or tag for Dockerfile target web."
  type        = string
}

variable "socket_image" {
  description = "Pinned Artifact Registry container image digest or tag for Dockerfile target socket."
  type        = string
}

variable "worker_image" {
  description = "Pinned Artifact Registry container image digest or tag for Dockerfile target worker."
  type        = string
}

variable "etl_image" {
  description = "Pinned Artifact Registry container image digest or tag for etl/Dockerfile."
  type        = string
}

variable "web_max_instances" {
  description = "Hard Cloud Run instance ceiling for statly-web to prevent runaway billing."
  type        = number
  default     = 2

  validation {
    condition     = var.web_max_instances >= 1 && var.web_max_instances <= 10
    error_message = "web_max_instances must be between 1 and 10."
  }
}

variable "socket_max_instances" {
  description = "Hard Cloud Run instance ceiling for statly-socket to prevent runaway billing."
  type        = number
  default     = 2

  validation {
    condition     = var.socket_max_instances >= 1 && var.socket_max_instances <= 5
    error_message = "socket_max_instances must be between 1 and 5."
  }
}

variable "worker_instance_count" {
  description = "Manual instance count for the always-on BullMQ draft worker pool. Defaults to 0, because the draft worker job runs drafts; set 1 only if that job fails."
  type        = number
  default     = 0

  validation {
    condition     = var.worker_instance_count >= 0 && var.worker_instance_count <= 2
    error_message = "worker_instance_count must be between 0 and 2."
  }
}

variable "enable_schedules" {
  description = "Enable the Cloud Scheduler triggers for the /api/cron routes. Defaults to false so schedules stay paused until post-deploy smoke checks pass."
  type        = bool
  default     = false
}

variable "enable_etl_schedule" {
  description = "Enable the Cloud Scheduler triggers for the AFL stats ETL. Separate from enable_schedules so the ETL can stay off out of season while the crons run."
  type        = bool
  default     = false
}

variable "afl_trade_story_public_enabled" {
  description = "Enable public AFL Trade Story pages on statly.com.au once the approved bundle is uploaded to GCS. The default is the live value, so an apply without it cannot take the pages down."
  type        = bool
  default     = true
}

variable "afl_trade_story_public_bundle_id" {
  description = "Owner-approved immutable trade-story-bundle:<sha256> identifier served on statly.com.au. Change the default when a new bundle is approved."
  type        = string
  default     = "trade-story-bundle:1bac2bbd6de71f841b3df2b1b15924c28a47412c8a23826f04728d1f257f7aea"

  validation {
    condition = (
      var.afl_trade_story_public_bundle_id == "" ||
      can(regex("^trade-story-bundle:[a-f0-9]{64}$", var.afl_trade_story_public_bundle_id))
    )
    error_message = "afl_trade_story_public_bundle_id must be empty or match trade-story-bundle:<64-hex-sha256>."
  }
}

variable "labels" {
  description = "Optional extra GCP labels applied to all label-supporting resources."
  type        = map(string)
  default     = {}

  validation {
    condition = alltrue([
      for key, value in var.labels :
      can(regex("^[a-z][a-z0-9_-]{0,62}$", key)) && can(regex("^[a-z0-9_-]{0,63}$", value))
    ])
    error_message = "GCP labels must use lowercase letters, digits, underscores, or hyphens."
  }
}

variable "enable_afl_live_stats" {
  description = "Shows player stats during games in league pages, read each minute from the AFL's own API. Off until the owner says so."
  type        = bool
  default     = false
}

variable "squiggle_contact_email" {
  description = "Contact email sent to Squiggle, the live AFL score source, as its terms require. Empty keeps live scores off."
  type        = string
  default     = ""
}
