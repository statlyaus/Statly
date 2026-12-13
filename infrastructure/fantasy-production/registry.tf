resource "google_artifact_registry_repository" "fantasy" {
  project       = var.gcp_project_id
  location      = var.gcp_region
  repository_id = local.name_prefix
  description   = "Container images for Statly AFL Fantasy (web, socket, draft worker, ETL)."
  format        = "DOCKER"

  cleanup_policies {
    id     = "keep-recent-versions"
    action = "KEEP"

    most_recent_versions {
      keep_count = 5
    }
  }

  depends_on = [google_project_service.required]
}
