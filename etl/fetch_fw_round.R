#!/usr/bin/env Rscript
# Requires: fitzRoy, jsonlite

# fitzRoy's fetch_player_stats(source = "footywire") column names, mapped to the
# row fields etl/normalizePlayerRow.ts reads. Every column is required: if fitzRoy
# or Footywire stops returning one, the fetch fails instead of exporting gaps.
FOOTYWIRE_COLUMNS <- c(
  Season = "season",
  Round = "round",
  Team = "team",
  Opposition = "opposition",
  Player = "player_name",
  K = "kicks",
  HB = "handballs",
  D = "disposals",
  M = "marks",
  T = "tackles",
  G = "goals",
  B = "behinds",
  HO = "hit_outs",
  CL = "clearances",
  I50 = "inside_50s",
  R50 = "rebound_50s",
  CG = "clangers",
  CP = "contested_possessions",
  UP = "uncontested_possessions",
  FF = "frees_for",
  FA = "frees_against",
  One.Percenters = "one_percenters",
  GA = "goal_assists",
  TO = "turnovers",
  ITC = "intercepts",
  MG = "metres_gained",
  CM = "contested_marks",
  ED = "effective_disposals",
  DE = "disposal_efficiency",
  SI = "score_involvements",
  TOG = "tog_pct"
)

# Footywire labels home-and-away rounds "Round N" and names finals. Each finals
# week is numbered on from the season's last home-and-away round (2025's Round 24
# is followed by finals rounds 25 to 28), the same rule etl/fixtureIngest.ts uses,
# so a final's stats carry the fixture's match_uid. An unknown label fails closed.
# A fetch of single matches passes that last round from the fixture, as
# fetch_fw_results.R does; a whole season's rows name it themselves.
FOOTYWIRE_FINALS_WEEK <- c(
  "Wildcard Final" = 1L,
  "Qualifying Final" = 1L,
  "Elimination Final" = 1L,
  "Semi Final" = 2L,
  "Preliminary Final" = 3L,
  "Grand Final" = 4L
)

footywire_round_number <- function(label, last_home_and_away_round = NULL) {
  label <- trimws(as.character(label))
  numbered <- grepl("^Round [0-9]+$", label)
  out <- rep(NA_integer_, length(label))
  out[numbered] <- as.integer(sub("^Round ", "", label[numbered]))

  finals <- !numbered
  unknown <- unique(label[finals & !(label %in% names(FOOTYWIRE_FINALS_WEEK))])
  if (length(unknown) > 0) {
    stop("Unknown Footywire round: ", paste(unknown, collapse = ", "), call. = FALSE)
  }
  if (any(finals)) {
    if (is.null(last_home_and_away_round)) {
      if (!any(numbered)) {
        stop("Footywire stats have finals but no numbered home-and-away round", call. = FALSE)
      }
      last_home_and_away_round <- max(out[numbered])
    }
    out[finals] <- last_home_and_away_round + unname(FOOTYWIRE_FINALS_WEEK[label[finals]])
  }
  out
}

# fitzRoy returns every round of the season (it ignores round_number for
# Footywire), so keep the requested round, a round range (used by backfill to
# avoid scraping the same season 24 times), or the latest round (finals included).
footywire_export_rows <- function(df, round_number = NA_integer_, round_range = NULL,
                                  last_home_and_away_round = NULL) {
  df <- as.data.frame(df, stringsAsFactors = FALSE)
  missing <- setdiff(names(FOOTYWIRE_COLUMNS), names(df))
  if (length(missing) > 0) {
    stop(
      "fitzRoy Footywire output is missing required columns: ",
      paste(missing, collapse = ", "),
      call. = FALSE
    )
  }

  out <- df[, names(FOOTYWIRE_COLUMNS), drop = FALSE]
  names(out) <- unname(FOOTYWIRE_COLUMNS)
  out$round <- footywire_round_number(out$round, last_home_and_away_round)

  if (!is.null(round_range)) {
    out <- out[!is.na(out$round) & out$round >= round_range[[1]] & out$round <= round_range[[2]], , drop = FALSE]
    if (nrow(out) == 0) {
      stop(
        "fitzRoy Footywire output has no rows for rounds ",
        round_range[[1]], "-", round_range[[2]],
        call. = FALSE
      )
    }
  } else {
    if (is.na(round_number)) {
      if (all(is.na(out$round))) {
        stop("fitzRoy Footywire output has no numbered rounds", call. = FALSE)
      }
      round_number <- max(out$round, na.rm = TRUE)
    }
    out <- out[!is.na(out$round) & out$round == round_number, , drop = FALSE]
    if (nrow(out) == 0) {
      stop("fitzRoy Footywire output has no rows for round ", round_number, call. = FALSE)
    }
  }

  # rough 80-minute game
  out$minutes <- round(0.8 * out$tog_pct, 0)
  rownames(out) <- NULL
  out
}

parse_round_selector <- function(raw) {
  if (is.null(raw) || length(raw) == 0 || is.na(raw)) {
    return(list(round = NA_integer_, range = NULL))
  }
  trimmed <- trimws(as.character(raw))
  if (!nzchar(trimmed)) {
    return(list(round = NA_integer_, range = NULL))
  }
  if (grepl("^[0-9]+$", trimmed)) {
    val <- as.integer(trimmed)
    if (is.na(val)) stop("Invalid round selector: ", trimmed, call. = FALSE)
    return(list(round = val, range = NULL))
  }
  if (grepl("^[0-9]+-[0-9]+$", trimmed)) {
    bounds <- as.integer(strsplit(trimmed, "-", fixed = TRUE)[[1]])
    if (any(is.na(bounds)) || bounds[[2]] < bounds[[1]]) {
      stop("Invalid round range: ", trimmed, call. = FALSE)
    }
    return(list(round = NA_integer_, range = bounds))
  }
  stop("Invalid round selector: ", trimmed, call. = FALSE)
}

# The matches Footywire's season list links stats for. Each id is read with the
# clubs and round of its own table row: a postponed game leaves a gap in the list,
# so an id's position does not say which match it is. The link selector and the
# round rule are fitzRoy's (fetch_footywire_match_ids and fetch_fixture_footywire).
footywire_posted_matches <- function(page) {
  link_selector <- ".data:nth-child(5) a"
  links <- rvest::html_nodes(page, link_selector)
  if (length(links) == 0) {
    return(data.frame(
      id = character(), round_label = character(), home = character(), away = character()
    ))
  }
  rows <- xml2::xml_find_all(xml2::xml_find_all(links, "ancestor::table[1]"), ".//tr")
  first_cell <- trimws(xml2::xml_text(xml2::xml_find_first(rows, "./td[1]|./th[1]")))
  heading <- which(grepl("Round|Final", first_cell))
  id <- stringr::str_extract(rvest::html_attr(rvest::html_node(rows, link_selector), "href"), "[0-9]+")
  posted <- which(!is.na(id))
  if (length(posted) != length(links)) {
    stop("Footywire's season list has match links outside its match rows", call. = FALSE)
  }
  section <- findInterval(posted, heading)
  if (any(section == 0)) stop("Footywire lists a match before any round", call. = FALSE)
  teams <- strsplit(
    trimws(xml2::xml_text(xml2::xml_find_first(rows[posted], "./td[2]"))),
    "\\s+v\\s+"
  )
  if (any(lengths(teams) != 2)) stop("Footywire lists a match without two clubs", call. = FALSE)
  data.frame(
    id = id[posted],
    round_label = first_cell[heading[section]],
    home = vapply(teams, `[[`, character(1), 1L),
    away = vapply(teams, `[[`, character(1), 2L)
  )
}

# The requested matches a fetcher's third argument names, as JSON.
parse_requested_matches <- function(raw) {
  requested <- jsonlite::fromJSON(raw)
  if (!is.data.frame(requested) || !all(c("matchUid", "round", "home", "away") %in% names(requested))) {
    stop("Requested matches must be a list of matchUid, round, home and away", call. = FALSE)
  }
  requested
}

read_posted_matches <- function(season) {
  footywire_posted_matches(
    xml2::read_html(paste0("https://www.footywire.com/afl/footy/ft_match_list?year=", season))
  )
}

# Finds the requested matches (a data frame of matchUid, round, home and away) in
# Footywire's match list and fixture. Returns the ids of the posted ones, the matchUids
# of the others, the list as read and the last home-and-away round.
# fetch_fw_results.R uses it too.
find_requested_matches <- function(season, requested) {
  # fitzRoy does not export this; refuse to guess if it moves.
  fitzroy <- asNamespace("fitzRoy")
  if (!exists("replace_teams", envir = fitzroy)) {
    stop("fitzRoy no longer provides replace_teams", call. = FALSE)
  }
  replace_teams <- get("replace_teams", envir = fitzroy)
  match_key <- function(round, home, away) {
    paste(round, replace_teams(trimws(home)), replace_teams(trimws(away)), sep = "|")
  }

  posted <- read_posted_matches(season)
  fixture <- as.data.frame(fetch_fixture(season = season, source = "footywire"))
  missing <- setdiff(c("Round.Name", "Home.Team", "Away.Team"), names(fixture))
  if (length(missing) > 0) {
    stop("fitzRoy Footywire fixture is missing columns: ", paste(missing, collapse = ", "),
      call. = FALSE
    )
  }
  round_label <- trimws(fixture$Round.Name)
  numbered <- grepl("^Round [0-9]+$", round_label)
  if (!any(numbered)) stop("Footywire fixture has no numbered round for ", season, call. = FALSE)
  last_round <- max(as.integer(sub("^Round ", "", round_label[numbered])))

  fixture_keys <- match_key(
    footywire_round_number(round_label, last_round), fixture$Home.Team, fixture$Away.Team
  )
  posted_keys <- match_key(
    footywire_round_number(posted$round_label, last_round), posted$home, posted$away
  )
  requested_keys <- match_key(requested$round, requested$home, requested$away)
  # A match read or named differently from the fixture must stop the run: skipped, it would look
  # like one that is not posted yet, and its stats would never arrive.
  if (!all(posted_keys %in% fixture_keys) || anyDuplicated(posted_keys)) {
    stop("Footywire's posted matches do not agree with its fixture", call. = FALSE)
  }
  unlisted <- !(requested_keys %in% fixture_keys)
  if (any(unlisted)) {
    stop("Footywire's fixture does not list ", paste(requested$matchUid[unlisted], collapse = ", "),
      call. = FALSE
    )
  }

  list(
    ids = posted$id[posted_keys %in% requested_keys],
    not_posted = requested$matchUid[!(requested_keys %in% posted_keys)],
    posted = posted,
    last_home_and_away_round = last_round
  )
}

# Reads only the requested matches' own Footywire pages, with fitzRoy's parser.
# fetch_player_stats cannot do this: it downloads fitzRoy's file of every season, then
# reads every match that file lacks. Returns the export rows and the requested matches
# that are not posted yet.
fetch_requested_matches <- function(season, requested) {
  fitzroy <- asNamespace("fitzRoy")
  if (!exists("fetch_footywire_stats", envir = fitzroy)) {
    stop("fitzRoy no longer provides fetch_footywire_stats", call. = FALSE)
  }
  found <- find_requested_matches(season, requested)
  if (length(found$ids) == 0) return(list(rows = NULL, not_posted = found$not_posted))
  stats <- get("fetch_footywire_stats", envir = fitzroy)(as.numeric(found$ids))
  list(
    rows = footywire_export_rows(
      stats,
      round_range = range(requested$round),
      last_home_and_away_round = found$last_home_and_away_round
    ),
    not_posted = found$not_posted
  )
}

# A command-line argument wins; the environment fills in only for a missing or empty
# one, so SEASON or ROUND in etl/.env never overrides what a backfill asks for.
arg_or_env <- function(args, index, name) {
  arg <- if (length(args) >= index) trimws(args[[index]]) else ""
  if (nzchar(arg)) arg else trimws(Sys.getenv(name))
}

main <- function() {
  # Set up library path for user-installed packages
  .libPaths("~/R/library")

  suppressPackageStartupMessages({
    library(fitzRoy)
    library(jsonlite)
  })

  args <- commandArgs(trailingOnly = TRUE)
  raw_season <- arg_or_env(args, 1, "SEASON")
  if (!nzchar(raw_season)) raw_season <- format(Sys.Date(), "%Y")
  season <- suppressWarnings(as.integer(raw_season))
  if (is.na(season) || season < 1897L) {
    stop("Season must be a valid year, got: ", raw_season, call. = FALSE)
  }

  # The live guard names its matches in a third argument; a round is for backfill and manual runs.
  end_line <- list()
  if (length(args) >= 3 && nzchar(args[[3]])) {
    fetched <- fetch_requested_matches(season, parse_requested_matches(args[[3]]))
    df <- fetched$rows
    end_line$not_posted <- I(fetched$not_posted)
  } else {
    selector <- parse_round_selector(arg_or_env(args, 2, "ROUND"))

    df <- fetch_player_stats(
      season = season,
      source = "footywire"
    )
    df <- footywire_export_rows(df, round_number = selector$round, round_range = selector$range)
  }

  # Write newline-delimited JSON to STDOUT (not file).
  # Subset the data frame one row at a time so mixed columns retain their native
  # numeric/character types; matrix-style row application coerces mixed columns.
  row_count <- if (is.null(df)) 0L else nrow(df)
  for (row_index in seq_len(row_count)) {
    row <- as.list(df[row_index, , drop = FALSE])
    json_line <- jsonlite::toJSON(row, auto_unbox = TRUE, na = "null")
    cat(json_line, "\n", sep = "")
  }
  # The reader writes nothing without this trailing sentinel, so an aborted R run never commits.
  cat(jsonlite::toJSON(c(list(end_of_stats = row_count), end_line), auto_unbox = TRUE), "\n", sep = "")
}

# Run only as a script, so tests can source the column mapping without fetching.
if (sys.nframe() == 0L) {
  main()
}
