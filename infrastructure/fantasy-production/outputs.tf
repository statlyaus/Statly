output "cloud_sql_connection_name" {
  description = "Cloud SQL Auth Proxy connection name (<project>:<region>:<instance>)."
  value       = google_sql_database_instance.fantasy.connection_name
}

output "cloud_sql_database_name" {
  description = "PostgreSQL database name for AFL Fantasy."
  value       = google_sql_database.fantasy.name
}

output "artifact_registry_repository" {
  description = "Docker image prefix in Artifact Registry."
  value       = "${var.gcp_region}-docker.pkg.dev/${var.gcp_project_id}/${google_artifact_registry_repository.fantasy.repository_id}"
}

output "web_service_uris" {
  description = "Default Cloud Run URL of each statly-web copy, by region. Visitors reach one of them through Firebase Hosting."
  value       = { for region, service in google_cloud_run_v2_service.web : region => service.uri }
}

output "socket_service_uri" {
  description = "Default Cloud Run URL for statly-socket (map custom domain socket_origin in Cloud Run)."
  value       = google_cloud_run_v2_service.socket.uri
}

output "etl_job_name" {
  description = "Cloud Run Job name for Footywire/fitzRoy ETL."
  value       = google_cloud_run_v2_job.etl.name
}

output "service_account_emails" {
  description = "Dedicated least-privilege service account email per workload."
  value       = { for k, sa in google_service_account.workload : k => sa.email }
}

output "secret_ids_to_populate" {
  description = "Secret Manager secret IDs whose versions operators must populate out of band."
  value       = { for k, s in google_secret_manager_secret.fantasy : k => s.secret_id }
}

output "memorystore_host" {
  description = "VPC-private Memorystore Redis host when use_gcp_memorystore = true; null when using external Redis Cloud."
  value       = var.use_gcp_memorystore ? google_redis_instance.fantasy[0].host : null
}

output "trade_bundles_bucket_name" {
  description = "Private GCS bucket storing owner-approved AFL trade story bundles."
  value       = google_storage_bucket.trade_bundles.name
}
