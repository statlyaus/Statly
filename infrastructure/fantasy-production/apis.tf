locals {
  core_apis = toset([
    "artifactregistry.googleapis.com",
    "billingbudgets.googleapis.com",
    "cloudscheduler.googleapis.com",
    "iam.googleapis.com",
    "run.googleapis.com",
    "secretmanager.googleapis.com",
    "sqladmin.googleapis.com",
    "storage.googleapis.com",
  ])

  memorystore_apis = var.use_gcp_memorystore ? toset([
    "compute.googleapis.com",
    "redis.googleapis.com",
  ]) : toset([])
}

resource "google_project_service" "required" {
  for_each = setunion(local.core_apis, local.memorystore_apis)

  project                    = var.gcp_project_id
  service                    = each.value
  disable_dependent_services = false
  disable_on_destroy         = false
}
