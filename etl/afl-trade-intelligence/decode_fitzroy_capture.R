#!/usr/bin/env Rscript

# This decoder runs only after exact RDS custody. It emits a typed interchange envelope without
# selecting provider fields, resolving identities, deriving metrics, or replacing missing values.

SCHEMA_VERSION <- "afl-trade-fitzroy-decoded-table/v1"
DECODER_VERSION <- "afl-trade-fitzroy-rds-decoder/v1"
FITZROY_VERSION <- "1.7.0"
EXPECTED_R_VERSION <- "4.5.1"

fail <- function(message) {
  cat(message, "\n", file = stderr(), sep = "")
  quit(status = 1L, save = "no")
}

args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 3L) {
  fail("Usage: decode_fitzroy_capture.R <exact-source.rds> <decode-context.json> <decoded-table.json>")
}
if (!requireNamespace("jsonlite", quietly = TRUE) || !requireNamespace("digest", quietly = TRUE)) {
  fail("The pinned jsonlite and digest runtime packages are required.")
}

rds_path <- args[[1L]]
context_path <- args[[2L]]
output_path <- args[[3L]]

context_bytes <- readBin(context_path, what = "raw", n = file.info(context_path)$size)
context <- jsonlite::fromJSON(rawToChar(context_bytes), simplifyVector = FALSE)
required_context <- c(
  "captureReceiptSha256", "capabilityId", "fitzRoyVersion", "authorizationCompetition",
  "authorizationSeason", "invocationSha256", "diagnosticsSha256", "sourceRdsSha256",
  "invocationArgumentsSha256", "sourceSchemaSha256", "dependencyLockSha256", "imageDigest", "expectedRowCount", "maximumRows",
  "maximumFields", "maximumCells", "maximumCellBytes", "maximumOutputBytes"
)
if (!identical(sort(names(context)), sort(required_context))) fail("Decode context fields are invalid.")
if (!identical(context$fitzRoyVersion, FITZROY_VERSION)) fail("Decode context fitzRoy version mismatch.")
for (field in c("captureReceiptSha256", "sourceRdsSha256", "sourceSchemaSha256")) {
  if (!grepl("^[a-f0-9]{64}$", context[[field]])) fail(paste0("Invalid ", field, "."))
}
for (field in c("invocationSha256", "invocationArgumentsSha256", "diagnosticsSha256", "dependencyLockSha256")) {
  if (!grepl("^[a-f0-9]{64}$", context[[field]])) fail(paste0("Invalid ", field, "."))
}
if (!grepl("^sha256:[a-f0-9]{64}$", context$imageDigest)) fail("Invalid imageDigest.")
for (field in c("expectedRowCount", "maximumRows", "maximumFields", "maximumCells", "maximumCellBytes", "maximumOutputBytes")) {
  value <- context[[field]]
  if (length(value) != 1L || !is.numeric(value) || is.na(value) || value <= 0 || value != floor(value)) {
    fail(paste0("Invalid positive integer bound: ", field, "."))
  }
}
if (context$expectedRowCount > context$maximumRows) fail("Expected row count exceeds the decoder row bound.")
if (!identical(as.character(getRversion()), EXPECTED_R_VERSION)) fail("Decoder R version mismatch.")
if (!identical(Sys.getenv("STATLY_R_LOCK_SHA256"), context$dependencyLockSha256)) {
  fail("Decoder dependency-lock identity mismatch.")
}
if (!identical(Sys.getenv("STATLY_CAPTURE_IMAGE_DIGEST"), context$imageDigest)) {
  fail("Decoder image identity mismatch.")
}

rds_bytes <- readBin(rds_path, what = "raw", n = file.info(rds_path)$size)
actual_rds_sha <- digest::digest(rds_bytes, algo = "sha256", serialize = FALSE)
if (!identical(actual_rds_sha, context$sourceRdsSha256)) fail("Exact RDS digest mismatch.")

table <- readRDS(rds_path)
if (!is.data.frame(table) || ncol(table) == 0L) fail("Exact RDS must contain a non-empty-field data frame.")
if (anyDuplicated(names(table)) != 0L) fail("Exact RDS contains duplicate field names.")
if (nrow(table) > context$maximumRows || ncol(table) > context$maximumFields || nrow(table) * ncol(table) > context$maximumCells) {
  fail("Decoded table exceeds the approved row or cell bound.")
}
if (nrow(table) != context$expectedRowCount) fail("Decoded RDS row count does not match capture diagnostics.")
unexpected_frame_attributes <- setdiff(names(attributes(table)), c("names", "row.names", "class"))
if (length(unexpected_frame_attributes) > 0L) fail("Unsupported data-frame attributes are present.")

bounded_text <- function(value, label) {
  encoded <- enc2utf8(as.character(value))
  if (nchar(encoded, type = "bytes") > context$maximumCellBytes) {
    fail(paste0(label, " exceeds the approved cell-byte bound."))
  }
  encoded
}

timezone_of <- function(column) {
  timezone <- attr(column, "tzone", exact = TRUE)
  if (is.null(timezone) || length(timezone) == 0L) return(NULL)
  paste(as.character(timezone), collapse = "|")
}

field_description <- function(column, name) {
  if (is.list(column) && !inherits(column, "POSIXlt")) {
    fail(paste0("Unsupported list column: ", name, "."))
  }
  if (inherits(column, "integer64")) fail(paste0("Unsupported integer64 column: ", name, "."))
  unexpected_attributes <- setdiff(names(attributes(column)), c("class", "levels", "tzone"))
  if (length(unexpected_attributes) > 0L) fail(paste0("Unsupported column attributes: ", name, "."))
  if (nchar(name, type = "bytes") > context$maximumCellBytes) fail("Field name exceeds the approved byte bound.")
  if (is.factor(column) && any(nchar(enc2utf8(levels(column)), type = "bytes") > context$maximumCellBytes)) {
    fail(paste0("Factor level exceeds the approved byte bound: ", name, "."))
  }
  list(
    name = name,
    storageType = typeof(column),
    classes = unname(as.list(class(column))),
    levels = if (is.factor(column)) unname(as.list(levels(column))) else NULL,
    timezone = timezone_of(column)
  )
}

MISSING_CELL <- list(kind = "missing")
NAN_CELL <- list(kind = "nan")
POS_INF_CELL <- list(kind = "positive_infinity")
NEG_INF_CELL <- list(kind = "negative_infinity")

encode_column <- function(column, field_name) {
  n <- length(column)
  if (n == 0L) return(list())

  if (is.factor(column)) {
    missing <- is.na(column)
    texts <- as.character(column)
    level_indices <- as.integer(unclass(column))
    out <- vector("list", n)
    for (i in seq_len(n)) {
      if (missing[i]) {
        out[[i]] <- MISSING_CELL
      } else {
        out[[i]] <- list(
          kind = "factor",
          value = bounded_text(texts[i], field_name),
          levelIndex = level_indices[i]
        )
      }
    }
    return(out)
  }
  if (inherits(column, "Date")) {
    missing <- is.na(column)
    formatted <- format(column, "%Y-%m-%d")
    raw_days <- sprintf("%.17g", as.numeric(unclass(column)))
    out <- vector("list", n)
    for (i in seq_len(n)) {
      if (missing[i]) {
        out[[i]] <- MISSING_CELL
      } else {
        out[[i]] <- list(kind = "date", value = formatted[i], rawDays = raw_days[i])
      }
    }
    return(out)
  }
  if (inherits(column, "POSIXct") || inherits(column, "POSIXlt")) {
    missing <- is.na(column)
    timezone <- timezone_of(column)
    posix_ct <- as.POSIXct(column)
    formatted <- format(posix_ct, "%Y-%m-%dT%H:%M:%OS6%z", tz = if (is.null(timezone)) "UTC" else timezone)
    epoch_seconds <- sprintf("%.17g", as.numeric(posix_ct))
    out <- vector("list", n)
    for (i in seq_len(n)) {
      if (missing[i]) {
        out[[i]] <- MISSING_CELL
      } else {
        out[[i]] <- list(
          kind = "datetime",
          value = formatted[i],
          timezone = timezone,
          epochSeconds = epoch_seconds[i]
        )
      }
    }
    return(out)
  }
  if (is.logical(column)) {
    missing <- is.na(column)
    out <- vector("list", n)
    for (i in seq_len(n)) {
      out[[i]] <- if (missing[i]) MISSING_CELL else list(kind = "logical", value = isTRUE(column[i]))
    }
    return(out)
  }
  if (is.integer(column)) {
    missing <- is.na(column)
    texts <- as.character(column)
    out <- vector("list", n)
    for (i in seq_len(n)) {
      out[[i]] <- if (missing[i]) MISSING_CELL else list(kind = "integer", value = texts[i])
    }
    return(out)
  }
  if (is.numeric(column)) {
    nan_flags <- is.nan(column)
    missing <- is.na(column) & !nan_flags
    inf_flags <- is.infinite(column)
    finite_mask <- !nan_flags & !missing & !inf_flags
    formatted <- character(n)
    if (any(finite_mask)) {
      finite_vals <- column[finite_mask]
      neg_zero <- (finite_vals == 0) & is.infinite(1 / finite_vals) & ((1 / finite_vals) < 0)
      finite_text <- sprintf("%.17g", finite_vals)
      if (any(neg_zero)) finite_text[neg_zero] <- "-0"
      formatted[finite_mask] <- finite_text
    }
    out <- vector("list", n)
    for (i in seq_len(n)) {
      if (nan_flags[i]) {
        out[[i]] <- NAN_CELL
      } else if (missing[i]) {
        out[[i]] <- MISSING_CELL
      } else if (inf_flags[i]) {
        out[[i]] <- if (column[i] > 0) POS_INF_CELL else NEG_INF_CELL
      } else {
        out[[i]] <- list(kind = "finite_number", value = formatted[i])
      }
    }
    return(out)
  }
  if (is.character(column)) {
    missing <- is.na(column)
    out <- vector("list", n)
    for (i in seq_len(n)) {
      out[[i]] <- if (missing[i]) MISSING_CELL else list(kind = "text", value = bounded_text(column[i], field_name))
    }
    return(out)
  }
  fail(paste0("Unsupported R column type for field ", field_name, ": ", typeof(column), "."))
}

fields <- unname(Map(field_description, table, names(table)))
encoded_columns <- unname(Map(encode_column, table, names(table)))
row_count <- nrow(table)
col_count <- length(encoded_columns)
rows <- vector("list", row_count)
for (row_index in seq_len(row_count)) {
  row_cells <- vector("list", col_count)
  for (col_index in seq_len(col_count)) {
    row_cells[[col_index]] <- encoded_columns[[col_index]][[row_index]]
  }
  rows[[row_index]] <- row_cells
}

output <- list(
  schemaVersion = SCHEMA_VERSION,
  captureReceiptSha256 = context$captureReceiptSha256,
  capabilityId = context$capabilityId,
  fitzRoyVersion = FITZROY_VERSION,
  authorizationCompetition = context$authorizationCompetition,
  authorizationSeason = context$authorizationSeason,
  invocationSha256 = context$invocationSha256,
  invocationArgumentsSha256 = context$invocationArgumentsSha256,
  diagnosticsSha256 = context$diagnosticsSha256,
  sourceRdsSha256 = context$sourceRdsSha256,
  sourceSchemaSha256 = context$sourceSchemaSha256,
  decoderRuntime = list(
    decoderVersion = DECODER_VERSION,
    rVersion = as.character(getRversion()),
    dependencyLockSha256 = context$dependencyLockSha256,
    imageDigest = context$imageDigest
  ),
  frame = list(classes = unname(as.list(class(table))), rowNames = unname(as.list(rownames(table)))),
  fields = fields,
  rows = rows
)

json <- jsonlite::toJSON(output, auto_unbox = TRUE, null = "null", digits = NA, na = "null")
if (nchar(json, type = "bytes") > context$maximumOutputBytes) fail("Decoded output exceeds the approved byte bound.")
writeBin(charToRaw(enc2utf8(json)), output_path)
