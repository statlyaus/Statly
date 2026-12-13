terraform {
  required_version = "= 1.12.5"

  backend "gcs" {
    bucket = "statly-4cbed-tofu-state"
    prefix = "fantasy-production"
  }

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
    google-beta = {
      source  = "hashicorp/google-beta"
      version = "~> 6.0"
    }
  }
}
