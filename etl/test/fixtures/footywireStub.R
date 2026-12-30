# Replaces the three calls fitzRoy 1.7.0 makes to the network, so its own code runs against generated
# Footywire pages and nothing leaves the machine. Every request is appended to STUB_LOG as
# "<kind>\t<url>\t<bytes>".
#
#   STUB_SEASON   JSON file: [{id, round, date, home, away, posted}], one entry per game, in list order
#   STUB_LOG      file the requests are appended to
#   STUB_LATENCY  seconds each request takes (default 0)
#   STUB_RDA      file served as fitzRoy's all-seasons player_stats.rda; without it that download fails
#   STUB_BROKEN   comma-separated match ids whose match page cannot be read
#   STUB_POSTS    match id Footywire posts as soon as any match page is read
local({
  games <- jsonlite::fromJSON(Sys.getenv("STUB_SEASON"))
  latency <- as.numeric(Sys.getenv("STUB_LATENCY", "0"))
  broken <- strsplit(Sys.getenv("STUB_BROKEN"), ",", fixed = TRUE)[[1]]
  log_request <- function(kind, url, bytes) {
    Sys.sleep(latency)
    cat(kind, "\t", url, "\t", bytes, "\n", sep = "", file = Sys.getenv("STUB_LOG"), append = TRUE)
  }

  list_page <- function() {
    headed <- !duplicated(games$round)
    rows <- vapply(seq_len(nrow(games)), function(i) {
      game <- games[i, ]
      paste0(
        if (headed[[i]]) {
          paste0(
            "<tr><td colspan='7'>", game$round, "</td></tr><tr><td>Date</td><td>Home v Away Teams</td>",
            "<td>Venue</td><td>Crowd</td><td>Result</td><td>Disposals</td><td>Goals</td></tr>"
          )
        },
        "<tr><td class='data'>", format(as.Date(game$date), "%a %d %b"), " 7:30pm</td><td class='data'><a>",
        game$home, "</a>\nv \n<a>", game$away, "</a></td><td class='data'>MCG</td><td class='data'></td>",
        "<td class='data'>",
        if (game$posted) paste0("<a href='ft_match_statistics?mid=", game$id, "'>90-80</a>"),
        "</td><td class='data'></td><td class='data'></td></tr>"
      )
    }, character(1))
    paste0("<html><body><table>", paste(rows, collapse = ""), "</table></body></html>")
  }

  basic <- c("K", "HB", "D", "M", "G", "B", "T", "HO", "GA", "I50", "CL", "CG", "R50", "FF", "FA", "AF", "SC")
  advanced <- c(
    "CP", "UP", "ED", "DE%", "CM", "GA", "MI5", "1%", "BO", "CCL", "SCL", "SI", "MG", "TO", "ITC", "T5", "TOG%"
  )
  match_page <- function(id, stats) {
    game <- games[games$id == id, ]
    empty <- "<table><tr><td>unused</td></tr></table>"
    side <- function(team) {
      rows <- vapply(1:22, function(n) {
        paste0(
          "<tr><td><a>", team, " Player ", letters[[n]], "</a></td>",
          paste0("<td>", (n + seq_along(stats)) %% 20, "</td>", collapse = ""), "</tr>"
        )
      }, character(1))
      paste0(
        "<table><tr><th>Player</th>", paste0("<th>", stats, "</th>", collapse = ""), "</tr>",
        paste(rows, collapse = ""), "</table>"
      )
    }
    paste0(
      "<html><body><div class='notice'>Advanced statistics</div>",
      "<table class='lnormtop'><tr><td>Match</td></tr><tr><td class='lnorm'>", game$round,
      ", MCG, Attendance: 1</td></tr><tr><td class='lnorm'>",
      format(as.Date(game$date), "%A, %d %B %Y"), ", 7:30 PM AEST</td></tr></table>",
      "<table id='matchscoretable'><tr><th>Team</th><th>Final</th></tr><tr><td><a>", game$home,
      "</a></td><td>90</td></tr><tr><td><a>", game$away, "</a></td><td>80</td></tr></table>",
      strrep(empty, 10), side(game$home), strrep(empty, 4), side(game$away), "</body></html>"
    )
  }

  replace_binding <- function(package, name, value) {
    namespace <- asNamespace(package)
    unlockBinding(name, namespace)
    assign(name, value, envir = namespace)
    lockBinding(name, namespace)
  }

  read_html <- get("read_html", asNamespace("xml2"))
  replace_binding("xml2", "read_html", function(x, ...) {
    if (!is.character(x) || !grepl("^https?://", x)) return(read_html(x, ...))
    page <- if (grepl("ft_match_list", x, fixed = TRUE)) {
      list_page()
    } else {
      match_page(sub("^.*mid=([0-9]+).*$", "\\1", x), if (grepl("advv=Y", x)) advanced else basic)
    }
    log_request("page", x, nchar(page, "bytes"))
    if (grepl("mid=", x, fixed = TRUE)) games$posted[games$id == Sys.getenv("STUB_POSTS")] <<- TRUE
    if (sub("^.*mid=([0-9]+).*$", "\\1", x) %in% broken) stop("HTTP error 500")
    read_html(page)
  })
  replace_binding("httr2", "req_perform", function(req, ...) {
    page <- list_page()
    log_request("page", req$url, nchar(page, "bytes"))
    # As httr2 does, so that last_request() and last_response() return this page.
    httr2_state <- get("the", envir = asNamespace("httr2"))
    httr2_state$last_request <- req
    httr2_state$last_response <- httr2::response(
      headers = "content-type: text/html", body = charToRaw(page), url = req$url
    )
    httr2_state$last_response
  })
  replace_binding("utils", "download.file", function(url, destfile, ...) {
    rda <- Sys.getenv("STUB_RDA")
    log_request("rda", url, if (nzchar(rda)) file.size(rda) else 0)
    if (!nzchar(rda)) stop("the stub serves no player_stats.rda")
    invisible(if (file.copy(rda, destfile, overwrite = TRUE)) 0L else 1L)
  })
})
