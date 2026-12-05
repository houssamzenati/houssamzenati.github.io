/* Click and reading events for the website, sent to GoatCounter.
 *
 * GoatCounter's own script (count.js) counts pageviews. This script adds events named
 * "<category>:<target>" for links that leave a page or download a file:
 *   paper:<id>           a paper link (arXiv, PMLR, OpenReview, DOI, or a link labelled Paper)
 *   code:github:<o>/<r>  a code repository
 *   cv:<path>  thesis:<file>  slides:<file>  teaching:<file or host>  download:<file>
 *   profile:<name>       Google Scholar, ORCID, GitHub profile, LinkedIn, ...
 *   contact:email        a mailto link (the address is not sent)
 *   outbound:<host>      any other external link
 *   section:<id>         a collapsible section opened
 *   engaged:30s          the page was visible for 30 seconds in total
 * Paper and code identifiers follow the rules of the monitoring pipeline
 * (visibility/sources/site.py, link_id), so clicks can be attributed to publications.
 * Nothing is sent when GoatCounter is not loaded or has been switched off in this browser
 * (count.js checks this itself).
 */
(function () {
  "use strict";

  var ARXIV = /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})/i;
  var PMLR = /proceedings\.mlr\.press\/(v\d+)\/([a-z0-9]+)/i;
  var OPENREVIEW = /openreview\.net\/(?:pdf|forum)\?id=([A-Za-z0-9_-]+)/i;
  var DOI = /(10\.\d{4,9}\/[^\s?#"')]+)/;
  var GITHUB_REPO = /github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/;
  var PAPER_TEXT = /^\[?\s*(paper|proceedings|pdf|preprint|article)\s*\]?$/i;
  var DOWNLOAD = /\.(pdf|zip|ipynb|py|r|tar|gz|bib|pptx?|key)$/;
  var PROFILES = [
    [/^scholar\.google\.[a-z.]+\/citations/, "google-scholar"],
    [/^orcid\.org\//, "orcid"],
    [/^github\.com\/[^/]+$/, "github"],
    [/(^|\.)linkedin\.com\//, "linkedin"],
    [/^(twitter|x)\.com\//, "x"],
    [/^bsky\.app\/profile\//, "bluesky"],
    [/^semanticscholar\.org\/author\//, "semantic-scholar"],
    [/^openreview\.net\/profile/, "openreview"],
    [/^dblp\.[a-z.]+\/pid\//, "dblp"],
    [/^researchgate\.net\/profile\//, "researchgate"]
  ];

  function linkId(href) {
    var m;
    if ((m = ARXIV.exec(href))) return "arxiv:" + m[1];
    if ((m = PMLR.exec(href))) return "pmlr:" + m[1] + "/" + m[2];
    if ((m = OPENREVIEW.exec(href))) return "openreview:" + m[1];
    if ((m = DOI.exec(href))) return "doi:" + m[1].toLowerCase();
    if ((m = GITHUB_REPO.exec(href))) return "github:" + (m[1] + "/" + m[2].replace(/(\.git)?[).,]*$/, "")).toLowerCase();
    return "url:" + href.replace(/^https?:\/\/(www\.)?/i, "").split(/[?#]/)[0].replace(/\/+$/, "").toLowerCase();
  }

  // Event name for a clicked link, or null when the click needs no event.
  function classify(href, text, page, siteHost) {
    var url;
    try { url = new URL(href); } catch (e) { return null; }
    text = (text || "").trim();
    if (url.protocol === "mailto:") return "contact:email";
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    var host = url.hostname.toLowerCase().replace(/^www\./, "");
    var path = url.pathname.toLowerCase();
    var file = path.split("/").pop();
    var teachingPage = page.indexOf("/teaching") === 0;
    if (host === String(siteHost).toLowerCase().replace(/^www\./, "")) {
      if (!DOWNLOAD.test(file)) return null;  // moving between pages is already counted as pageviews
      if (/^\/cv/.test(path)) return "cv:" + path;
      if (/thesis|manuscript/.test(file)) return "thesis:" + file;
      if (teachingPage) return "teaching:" + file;
      if (path.indexOf("/assets/slides/") === 0) return "slides:" + file;
      return "download:" + file;
    }
    var id = linkId(href);
    if (/^(arxiv|pmlr|openreview|doi):/.test(id) || PAPER_TEXT.test(text)) return "paper:" + id;
    var where = host + path.replace(/\/+$/, "");
    for (var i = 0; i < PROFILES.length; i++) {
      if (PROFILES[i][0].test(where)) return "profile:" + PROFILES[i][1];
    }
    if (id.indexOf("github:") === 0) return "code:" + id;
    if (teachingPage) return "teaching:" + host;
    return "outbound:" + host;
  }

  if (typeof module === "object" && module.exports) {  // tests run this file in Node
    module.exports = { linkId: linkId, classify: classify };
    return;
  }

  function send(path, title) {
    var gc = window.goatcounter;
    if (!gc || typeof gc.count !== "function") return;
    gc.count({
      path: path, event: true,
      title: String(title || "").replace(/\s+/g, " ").trim().slice(0, 120),
      referrer: location.origin + location.pathname
    });
  }

  function onClick(event) {
    if (event.type === "auxclick" && event.button !== 1) return;  // middle click opens a new tab
    var a = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!a) return;
    var path = classify(a.href, a.textContent, location.pathname, location.hostname);
    if (!path) return;
    var item = a.closest("li");
    var strong = item && item.querySelector("strong");  // the publication or talk title
    send(path, strong ? strong.textContent : (a.textContent || a.title || path));
  }
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);

  var opened = {};
  document.addEventListener("toggle", function (event) {
    var d = event.target;
    if (!d || d.tagName !== "DETAILS" || !d.open || !d.id || opened[d.id]) return;
    opened[d.id] = true;
    var summary = d.querySelector("summary");
    send("section:" + d.id, summary ? summary.textContent : d.id);
  }, true);

  // Reading: one event once the page has been visible for 30 seconds in total.
  var visibleMs = 0, since = document.visibilityState === "visible" ? Date.now() : null, done = false;
  function tick() {
    if (since !== null) { visibleMs += Date.now() - since; since = Date.now(); }
    if (!done && visibleMs >= 30000) { done = true; clearInterval(timer); send("engaged:30s", document.title); }
  }
  var timer = setInterval(tick, 5000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") { since = Date.now(); } else { tick(); since = null; }
  });
})();
