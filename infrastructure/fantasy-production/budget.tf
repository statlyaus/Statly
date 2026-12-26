# Free GCP Billing Budget Alert. Emails the billing account administrator at 25%, 62.5% and 95% of
# monthly_budget_usd, which is billed in AUD.

data "google_project" "current" {
  project_id = var.gcp_project_id
}

resource "google_billing_budget" "fantasy_credit_guard" {
  count = var.billing_account_id != null ? 1 : 0

  billing_account = var.billing_account_id
  display_name    = "Statly Fantasy Credit Guard (AUD ${var.monthly_budget_usd})"

  budget_filter {
    projects               = ["projects/${data.google_project.current.number}"]
    credit_types_treatment = "EXCLUDE_ALL_CREDITS"
  }

  amount {
    specified_amount {
      currency_code = "AUD"
      units         = tostring(var.monthly_budget_usd)
    }
  }

  threshold_rules {
    threshold_percent = 0.25
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 0.625
    spend_basis       = "CURRENT_SPEND"
  }

  threshold_rules {
    threshold_percent = 0.95
    spend_basis       = "CURRENT_SPEND"
  }

  # Without billing_account_id the count above is 0, which would delete the live alert.
  lifecycle {
    prevent_destroy = true
  }

  depends_on = [google_project_service.required]
}
