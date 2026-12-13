# Optional VPC-private GCP Memorystore for Redis.
# Defaults to disabled (use_gcp_memorystore = false) on the Google AI Ultra 5x $40/mo credit tier,
# where Redis Cloud Sydney (Free 30 MB or Essentials 250 MB $5/mo) is supplied via Secret Manager
# (`statly-fantasy-redis-url`). Flipping use_gcp_memorystore = true provisions Memorystore with TLS
# and `noeviction` (required for BullMQ draft timers) without changing application code.

resource "google_redis_instance" "fantasy" {
  count = var.use_gcp_memorystore ? 1 : 0

  project                 = var.gcp_project_id
  name                    = "${local.name_prefix}-redis"
  region                  = var.gcp_region
  tier                    = "BASIC"
  memory_size_gb          = var.memorystore_memory_size_gb
  redis_version           = "REDIS_7_2"
  auth_enabled            = true
  transit_encryption_mode = "SERVER_AUTHENTICATION"

  redis_configs = {
    maxmemory-policy = "noeviction"
  }

  depends_on = [google_project_service.required]
}
