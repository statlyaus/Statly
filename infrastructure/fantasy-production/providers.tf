locals {
  name_prefix = "statly-fantasy"
  common_labels = merge(
    var.labels,
    {
      application = "statly-fantasy"
      environment = "production"
      managed_by  = "opentofu"
    }
  )
}

provider "google" {
  project        = var.gcp_project_id
  region         = var.gcp_region
  default_labels = local.common_labels
}

provider "google-beta" {
  project        = var.gcp_project_id
  region         = var.gcp_region
  default_labels = local.common_labels
}
