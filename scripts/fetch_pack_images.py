# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "requests>=2.32.0",
#   "pillow>=11.0.0",
# ]
# ///
"""Resumable local WebP image fetcher, cover collage builder, and visual audit generator."""

from __future__ import annotations

import argparse
import html
import io
import json
import os
import re
import sys
import time
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests
from PIL import Image, ImageDraw, ImageOps

# >>> CONSTANTS
ROOT = Path(__file__).resolve().parent.parent
CATALOG_PATH = ROOT / "scripts" / ".catalog-export.json"
CARDS_DIR = ROOT / "public" / "cards"
AUDIT_HTML_PATH = ROOT / "scripts" / "image-audit.html"
MISSING_JSON_PATH = ROOT / "scripts" / ".missing-images.json"

USER_AGENT = "BlindDeckAssetFetcher/1.0 (https://github.com/dummycodertech/blind-deck)"
REQUEST_TIMEOUT = 15

ANILIST_CHARACTER_PACKS = {"anime-fighters"}
ANILIST_MEDIA_PACKS = {"goat-anime-series"}
TMDB_MOVIE_PACKS = {"movies", "bollywood-classics"}
TMDB_TV_PACKS = {"binge-tv-shows"}
POKEMON_PACKS = {"iconic-pokemon"}

EXCLUDED_COMMONS_TOKENS = (
    "map",
    "flag",
    "coat of arms",
    "logo",
    "icon",
    "diagram",
    "chart",
    "signature",
    "seal",
    "emblem",
    "watermark",
    "placeholder",
    "stamp",
    "coin",
    "silhouette",
)

POKEMON_SLUG_FIXES = {
    "mr-mime": "mr-mime",
    "ho-oh": "ho-oh",
    "pikachu-trainer-mascot": "pikachu",
}

SESSION = requests.Session()
SESSION.headers.update({"User-Agent": USER_AGENT})

_last_call_by_host: dict[str, float] = {}


# >>> HTTP HELPERS WITH POLITE RATE LIMITING AND 429 BACKOFF
def throttled_request(
    method: str,
    url: str,
    *,
    host_key: str,
    min_interval: float,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> requests.Response | None:
    last = _last_call_by_host.get(host_key, 0.0)
    wait = min_interval - (time.monotonic() - last)
    if wait > 0:
        time.sleep(wait)

    delay = 1.5
    for attempt in range(3):
        try:
            _last_call_by_host[host_key] = time.monotonic()
            resp = SESSION.request(
                method,
                url,
                params=params,
                json=json_body,
                headers=headers,
                timeout=REQUEST_TIMEOUT,
            )
        except requests.RequestException:
            if attempt == 2:
                return None
            time.sleep(delay)
            delay *= 2
            continue

        if resp.status_code == 429:
            retry_after = resp.headers.get("Retry-After")
            sleep_for = float(retry_after) if retry_after and retry_after.isdigit() else delay
            time.sleep(min(sleep_for, 12.0))
            delay *= 2
            continue

        if resp.status_code in (500, 502, 503, 504) and attempt < 2:
            time.sleep(delay)
            delay *= 2
            continue

        return resp

    return None


def is_supported_photo_url(url: str) -> bool:
    lower = url.lower().split("?")[0]
    if lower.endswith((".svg", ".gif", ".tif", ".tiff", ".pdf", ".ogg", ".webm")):
        return False
    return True


def download_image_bytes(url: str) -> bytes | None:
    if not url or not is_supported_photo_url(url):
        return None
    resp = throttled_request("GET", url, host_key="download", min_interval=0.12)
    if resp is None or resp.status_code != 200:
        return None
    ctype = (resp.headers.get("Content-Type") or "").lower()
    if ctype and not ("image/" in ctype or "octet-stream" in ctype):
        return None
    if len(resp.content) < 1024:
        return None
    return resp.content


# >>> SOURCE FETCHERS
def fetch_pokeapi(query: str) -> str | None:
    slug = query.strip().lower().replace(" ", "-")
    slug = POKEMON_SLUG_FIXES.get(slug, slug)
    slug = re.sub(r"[^a-z0-9-]", "", slug)
    resp = throttled_request(
        "GET",
        f"https://pokeapi.co/api/v2/pokemon/{quote(slug)}",
        host_key="pokeapi",
        min_interval=0.15,
    )
    if resp is None or resp.status_code != 200:
        return None
    try:
        data = resp.json()
        sprites = data.get("sprites", {})
        artwork = sprites.get("other", {}).get("official-artwork", {}).get("front_default")
        if artwork:
            return str(artwork)
        fallback = sprites.get("front_default")
        return str(fallback) if fallback else None
    except ValueError:
        return None


def fetch_anilist_character(query: str, card_name: str) -> str | None:
    gql = """
    query ($search: String) {
      Character(search: $search) {
        image { large }
      }
    }
    """
    candidates = [query.strip(), card_name.strip()]
    seen: set[str] = set()
    for term in candidates:
        if not term or term.lower() in seen:
            continue
        seen.add(term.lower())
        resp = throttled_request(
            "POST",
            "https://graphql.anilist.co",
            host_key="anilist",
            min_interval=0.85,
            json_body={"query": gql, "variables": {"search": term}},
        )
        if resp is None or resp.status_code != 200:
            continue
        try:
            data = resp.json()
            url = (
                data.get("data", {})
                .get("Character", {})
                .get("image", {})
                .get("large")
            )
            if url:
                return str(url)
        except (ValueError, AttributeError):
            continue
    return None


def fetch_anilist_media(query: str, card_name: str) -> str | None:
    gql = """
    query ($search: String) {
      Media(search: $search, type: ANIME) {
        coverImage { extraLarge large }
      }
    }
    """
    for term in (query.strip(), card_name.strip()):
        if not term:
            continue
        resp = throttled_request(
            "POST",
            "https://graphql.anilist.co",
            host_key="anilist",
            min_interval=0.85,
            json_body={"query": gql, "variables": {"search": term}},
        )
        if resp is None or resp.status_code != 200:
            continue
        try:
            data = resp.json()
            cover = data.get("data", {}).get("Media", {}).get("coverImage", {})
            url = cover.get("extraLarge") or cover.get("large")
            if url:
                return str(url)
        except (ValueError, AttributeError):
            continue
    return None


def fetch_tmdb(query: str, media_type: str, api_key: str) -> str | None:
    year_match = re.search(r"\b(19\d{2}|20\d{2})\b", query)
    year = year_match.group(1) if year_match else None
    title = re.sub(r"\s+\b(19\d{2}|20\d{2})\b\s*$", "", query).strip()
    params: dict[str, Any] = {"api_key": api_key, "query": title}
    if year:
        params["year" if media_type == "movie" else "first_air_date_year"] = year
    resp = throttled_request(
        "GET",
        f"https://api.themoviedb.org/3/search/{media_type}",
        host_key="tmdb",
        min_interval=0.15,
        params=params,
    )
    if resp is None or resp.status_code != 200:
        return None
    try:
        results = resp.json().get("results", [])
        for entry in results:
            poster = entry.get("poster_path")
            if poster:
                return f"https://image.tmdb.org/t/p/w342{poster}"
    except ValueError:
        return None
    return None


def fetch_wikipedia_rest(title: str) -> str | None:
    cleaned = title.strip().replace(" ", "_")
    resp = throttled_request(
        "GET",
        f"https://en.wikipedia.org/api/rest_v1/page/summary/{quote(cleaned, safe='()')}",
        host_key="wikimedia",
        min_interval=0.25,
    )
    if resp is None or resp.status_code != 200:
        return None
    try:
        data = resp.json()
        thumb = data.get("thumbnail", {}).get("source")
        if thumb and is_supported_photo_url(str(thumb)):
            return str(thumb)
        original = data.get("originalimage", {}).get("source")
        if original and is_supported_photo_url(str(original)):
            return str(original)
    except ValueError:
        return None
    return None


def fetch_wikipedia_search(query: str) -> str | None:
    resp = throttled_request(
        "GET",
        "https://en.wikipedia.org/w/api.php",
        host_key="wikimedia",
        min_interval=0.25,
        params={
            "action": "query",
            "generator": "search",
            "gsrsearch": query,
            "gsrlimit": 4,
            "prop": "pageimages",
            "piprop": "thumbnail",
            "pithumbsize": 512,
            "format": "json",
        },
    )
    if resp is None or resp.status_code != 200:
        return None
    try:
        pages = resp.json().get("query", {}).get("pages", {})
        sorted_pages = sorted(pages.values(), key=lambda p: p.get("index", 999))
        for page in sorted_pages:
            src = page.get("thumbnail", {}).get("source")
            if src and is_supported_photo_url(str(src)):
                return str(src)
    except ValueError:
        return None
    return None


def fetch_wikimedia_commons(query: str) -> str | None:
    resp = throttled_request(
        "GET",
        "https://commons.wikimedia.org/w/api.php",
        host_key="wikimedia",
        min_interval=0.25,
        params={
            "action": "query",
            "generator": "search",
            "gsrnamespace": 6,
            "gsrsearch": query,
            "gsrlimit": 6,
            "prop": "imageinfo",
            "iiprop": "url|mime|size",
            "iiurlwidth": 512,
            "format": "json",
        },
    )
    if resp is None or resp.status_code != 200:
        return None
    try:
        pages = resp.json().get("query", {}).get("pages", {})
        sorted_pages = sorted(pages.values(), key=lambda p: p.get("index", 999))
        for page in sorted_pages:
            title_lower = str(page.get("title", "")).lower()
            if any(tok in title_lower for tok in EXCLUDED_COMMONS_TOKENS):
                continue
            infos = page.get("imageinfo", [])
            if not infos:
                continue
            info = infos[0]
            mime = str(info.get("mime", "")).lower()
            if mime not in ("image/jpeg", "image/png", "image/webp"):
                continue
            width = int(info.get("width", 0))
            if width < 200:
                continue
            url = info.get("thumburl") or info.get("url")
            if url and is_supported_photo_url(str(url)):
                return str(url)
    except ValueError:
        return None
    return None


def resolve_image_url(
    pack_id: str,
    card: dict[str, Any],
    tmdb_key: str | None,
) -> tuple[str | None, str]:
    query = str(card.get("imageQuery") or card["name"])
    name = str(card["name"])

    if pack_id in POKEMON_PACKS or card.get("imageFit") == "contain":
        url = fetch_pokeapi(query)
        if url:
            return url, "pokeapi"

    if pack_id in ANILIST_CHARACTER_PACKS:
        url = fetch_anilist_character(query, name)
        if url:
            return url, "anilist-char"

    if pack_id in ANILIST_MEDIA_PACKS:
        url = fetch_anilist_media(query, name)
        if url:
            return url, "anilist-media"

    if tmdb_key and (pack_id in TMDB_MOVIE_PACKS or pack_id in TMDB_TV_PACKS):
        media_type = "movie" if pack_id in TMDB_MOVIE_PACKS else "tv"
        url = fetch_tmdb(query, media_type, tmdb_key)
        if url:
            return url, f"tmdb-{media_type}"

    url = fetch_wikipedia_rest(query)
    if url:
        return url, "wiki-rest"

    url = fetch_wikipedia_search(query)
    if url:
        return url, "wiki-search"

    # Retry Wikipedia with just the card name if query had extra qualifiers.
    if query.strip().lower() != name.strip().lower():
        url = fetch_wikipedia_rest(name)
        if url:
            return url, "wiki-rest-name"

    url = fetch_wikimedia_commons(query)
    if url:
        return url, "commons"

    return None, "missing"


# >>> PILLOW WEBP PROCESSING
def save_webp_thumbnail(raw_bytes: bytes, out_path: Path, image_fit: str) -> bool:
    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            if img.width < 100 or img.height < 100:
                return False

            if image_fit == "contain":
                rgba = img.convert("RGBA")
                fitted = ImageOps.contain(rgba, (256, 256), method=Image.Resampling.LANCZOS)
                canvas = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
                offset = ((256 - fitted.width) // 2, (256 - fitted.height) // 2)
                canvas.paste(fitted, offset, fitted)
                out_path.parent.mkdir(parents=True, exist_ok=True)
                canvas.save(out_path, format="WEBP", quality=80, method=6)
                return True

            rgb = img.convert("RGB")
            centering = (0.5, 0.18) if image_fit == "portrait" else (0.5, 0.5)
            cropped = ImageOps.fit(
                rgb,
                (256, 256),
                method=Image.Resampling.LANCZOS,
                centering=centering,
            )
            out_path.parent.mkdir(parents=True, exist_ok=True)
            cropped.save(out_path, format="WEBP", quality=80, method=6)
            return True
    except Exception:
        return False


def build_pack_cover(pack: dict[str, Any]) -> bool:
    pack_id = pack["id"]
    pack_dir = CARDS_DIR / pack_id
    if not pack_dir.exists():
        return False

    tier5 = [c for c in pack["cards"] if c.get("qualityTier") == 5]
    ordered = tier5 + [c for c in pack["cards"] if c.get("qualityTier") != 5]
    chosen: list[Path] = []
    for card in ordered:
        candidate = pack_dir / f"{card['id']}.webp"
        if candidate.exists():
            chosen.append(candidate)
        if len(chosen) == 4:
            break

    if not chosen:
        return False

    while len(chosen) < 4:
        chosen.append(chosen[len(chosen) % len(chosen)])

    canvas = Image.new("RGB", (512, 512), (22, 20, 18))
    positions = [(0, 0), (256, 0), (0, 256), (256, 256)]
    for path_item, (x, y) in zip(chosen, positions):
        try:
            with Image.open(path_item) as tile:
                if tile.mode == "RGBA":
                    bg = Image.new("RGBA", tile.size, (27, 25, 23, 255))
                    bg.alpha_composite(tile)
                    tile_rgb = bg.convert("RGB")
                else:
                    tile_rgb = tile.convert("RGB")
                resized = ImageOps.fit(tile_rgb, (256, 256), method=Image.Resampling.LANCZOS)
                canvas.paste(resized, (x, y))
        except Exception:
            continue

    draw = ImageDraw.Draw(canvas)
    draw.rectangle([254, 0, 258, 512], fill=(22, 20, 18))
    draw.rectangle([0, 254, 512, 258], fill=(22, 20, 18))
    canvas.save(pack_dir / "_cover.webp", format="WEBP", quality=82, method=6)
    return True


# >>> AUDIT CONTACT SHEET GENERATOR
def generate_audit_html(catalog: list[dict[str, Any]]) -> dict[str, Any]:
    total_cards = 0
    total_present = 0
    total_bytes = 0
    missing_entries: list[dict[str, str]] = []
    sections: list[str] = []
    options: list[str] = []

    for pack in catalog:
        pack_id = pack["id"]
        pack_name = pack["name"]
        pack_dir = CARDS_DIR / pack_id
        pack_present = 0
        card_html_parts: list[str] = []

        for card in pack["cards"]:
            total_cards += 1
            file_path = pack_dir / f"{card['id']}.webp"
            exists = file_path.exists()
            if exists:
                total_present += 1
                pack_present += 1
                total_bytes += file_path.stat().st_size
                rel = f"../public/cards/{pack_id}/{card['id']}.webp"
                preview = f'<img src="{html.escape(rel)}" alt="{html.escape(card["name"])}" loading="lazy" />'
                badge = '<span class="ok">OK</span>'
                cls = "card present"
            else:
                missing_entries.append(
                    {
                        "packId": pack_id,
                        "cardId": card["id"],
                        "name": card["name"],
                        "imageQuery": card.get("imageQuery", ""),
                    }
                )
                preview = '<div class="miss-box">NO IMAGE</div>'
                badge = '<span class="miss">MISSING (SVG FALLBACK)</span>'
                cls = "card missing"

            card_html_parts.append(
                f'<div class="{cls}">'
                f'{preview}'
                f'<div class="meta">'
                f'<div class="name">{html.escape(card["name"])}</div>'
                f'<div class="slug">{html.escape(card["id"])}</div>'
                f'<div class="query">{html.escape(card.get("imageQuery", ""))}</div>'
                f'{badge}'
                f'</div></div>'
            )

        options.append(f'<option value="{html.escape(pack_id)}">{html.escape(pack_name)} ({pack_present}/{len(pack["cards"])})</option>')
        sections.append(
            f'<section id="pack-{html.escape(pack_id)}" class="pack">'
            f'<h2>{html.escape(pack_name)} <span class="count">{pack_present} / {len(pack["cards"])}</span></h2>'
            f'<div class="grid">{"".join(card_html_parts)}</div>'
            f'</section>'
        )

    size_mb = total_bytes / (1024 * 1024)
    page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Blind Deck Image Audit</title>
<style>
  body {{ margin:0; font-family: system-ui, sans-serif; background:#121110; color:#f5f0e6; }}
  header {{ position:sticky; top:0; z-index:10; background:#1b1917; border-bottom:1px solid #332e29; padding:12px 20px; display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; }}
  .stats {{ font-family: ui-monospace, monospace; font-size:13px; }}
  button, select {{ background:#24211e; color:#f5f0e6; border:1px solid #4a433b; border-radius:8px; padding:8px 12px; font-size:12px; cursor:pointer; }}
  button.active {{ background:#ef4444; border-color:#ef4444; color:#fff; font-weight:700; }}
  main {{ padding:16px 20px 60px; max-width:1400px; margin:0 auto; }}
  h2 {{ margin:24px 0 10px; font-size:18px; display:flex; gap:10px; align-items:center; }}
  .count {{ font-family:ui-monospace, monospace; font-size:12px; background:#24211e; padding:2px 8px; border-radius:6px; color:#f5c438; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fill, minmax(156px, 1fr)); gap:10px; }}
  .card {{ background:#1b1917; border:1px solid #2c2723; border-radius:10px; overflow:hidden; display:flex; flex-direction:column; }}
  .card img {{ width:128px; height:128px; object-fit:cover; margin:8px auto 0; border-radius:8px; background:#0f0e0d; }}
  .miss-box {{ width:128px; height:128px; margin:8px auto 0; border-radius:8px; background:#2b1212; border:1px dashed #ef4444; display:flex; align-items:center; justify-content:center; font-size:11px; color:#f87171; font-weight:700; }}
  .meta {{ padding:8px; font-size:11px; display:flex; flex-direction:column; gap:2px; }}
  .name {{ font-weight:700; font-size:12px; }}
  .slug, .query {{ font-family:ui-monospace, monospace; color:#a8a095; font-size:10px; word-break:break-word; }}
  .ok {{ margin-top:4px; align-self:flex-start; background:#14532d; color:#86efac; padding:1px 6px; border-radius:4px; font-size:9px; font-weight:700; }}
  .miss {{ margin-top:4px; align-self:flex-start; background:#dc2626; color:#fff; padding:1px 6px; border-radius:4px; font-size:9px; font-weight:700; }}
  body.missing-only .card.present {{ display:none; }}
</style>
</head>
<body>
<header>
  <div class="stats">Fetched: <strong>{total_present} / {total_cards}</strong> | Disk: <strong>{size_mb:.2f} MB</strong> | Missing: <strong>{len(missing_entries)}</strong></div>
  <div style="display:flex; gap:8px; align-items:center;">
    <select id="jump" onchange="if(this.value) location.hash='pack-'+this.value">
      <option value="">Jump to pack...</option>
      {"".join(options)}
    </select>
    <button id="toggleMissing" type="button">SHOW MISSING ONLY</button>
  </div>
</header>
<main>{"".join(sections)}</main>
<script>
  const btn = document.getElementById('toggleMissing');
  btn.addEventListener('click', () => {{
    const active = document.body.classList.toggle('missing-only');
    btn.classList.toggle('active', active);
  }});
</script>
</body>
</html>
"""
    AUDIT_HTML_PATH.write_text(page, encoding="utf-8")
    MISSING_JSON_PATH.write_text(json.dumps(missing_entries, indent=2), encoding="utf-8")
    return {
        "totalCards": total_cards,
        "totalPresent": total_present,
        "missing": len(missing_entries),
        "sizeMb": round(size_mb, 2),
    }


# >>> MAIN CLI
def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch local 256x256 WebP card images for Blind Deck.")
    parser.add_argument("--pack", action="append", default=[], help="Pack ID(s), repeatable or comma-separated")
    parser.add_argument("--only-missing", action="store_true", default=True, help="Skip existing WebP files")
    parser.add_argument("--force", action="store_true", help="Overwrite existing WebP files")
    parser.add_argument("--limit", type=int, default=0, help="Max cards per pack to fetch")
    parser.add_argument("--covers-only", action="store_true", help="Only rebuild _cover.webp collages and audit HTML")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not CATALOG_PATH.exists():
        print(f"Missing {CATALOG_PATH}. Run: npm run catalog:export", file=sys.stderr)
        return 1

    catalog: list[dict[str, Any]] = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    requested: set[str] = set()
    for raw in args.pack:
        for item in raw.split(","):
            if item.strip():
                requested.add(item.strip())

    selected = [p for p in catalog if not requested or p["id"] in requested]
    if not selected:
        print("No matching packs found.", file=sys.stderr)
        return 1

    tmdb_key = os.environ.get("TMDB_API_KEY") or None
    only_missing = False if args.force else args.only_missing

    fetched_total = 0
    skipped_total = 0
    failed_total = 0

    for pack in selected:
        pack_id = pack["id"]
        if args.covers_only:
            ok = build_pack_cover(pack)
            print(f"[{pack_id}] cover={'OK' if ok else 'SKIP'}")
            continue

        cards = pack["cards"][: args.limit] if args.limit > 0 else pack["cards"]
        pack_ok = 0
        pack_skip = 0
        pack_fail = 0

        for card in cards:
            out_path = CARDS_DIR / pack_id / f"{card['id']}.webp"
            if only_missing and out_path.exists():
                pack_skip += 1
                continue

            url, source = resolve_image_url(pack_id, card, tmdb_key)
            if not url:
                pack_fail += 1
                print(f"  [MISS] {pack_id}/{card['id']} ({card.get('imageQuery', '')})")
                continue

            raw_bytes = download_image_bytes(url)
            image_fit = str(card.get("imageFit") or pack.get("imageFit") or "center")
            if raw_bytes and save_webp_thumbnail(raw_bytes, out_path, image_fit):
                pack_ok += 1
                print(f"  [OK]   {pack_id}/{card['id']} <- {source}")
            else:
                pack_fail += 1
                print(f"  [FAIL] {pack_id}/{card['id']} <- {source} (invalid image)")

        build_pack_cover(pack)
        fetched_total += pack_ok
        skipped_total += pack_skip
        failed_total += pack_fail
        print(f"[{pack_id}] ok={pack_ok} skip={pack_skip} fail={pack_fail}")

    summary = generate_audit_html(catalog)
    print(
        f"\nSummary: fetched={fetched_total} skipped={skipped_total} failed={failed_total} | "
        f"Audit: {summary['totalPresent']}/{summary['totalCards']} present ({summary['sizeMb']} MB)"
    )
    print(f"Audit HTML: {AUDIT_HTML_PATH}")
    print(f"Missing JSON: {MISSING_JSON_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
