# /// script
# requires-python = ">=3.11"
# dependencies = [
#   "requests>=2.32.0",
#   "pillow>=11.0.0",
# ]
# ///
"""Resumable local WebP image fetcher with cross-pack reuse, gag guards, cover collages, and audit HTML."""

from __future__ import annotations

import argparse
import html
import io
import json
import os
import re
import shutil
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

USER_AGENT = "BlindDeckAssetFetcher/1.1 (https://github.com/dummycodertech/blind-deck)"
REQUEST_TIMEOUT = 15

ANILIST_CHARACTER_PACKS = {"anime-fighters"}
ANILIST_MEDIA_PACKS = {"goat-anime-series"}
TMDB_MOVIE_PACKS = {"movies", "bollywood-classics"}
TMDB_TV_PACKS = {"binge-tv-shows"}
POKEMON_PACKS = {"iconic-pokemon"}

ANIME_QUERY_HINTS = (
    "one piece",
    "naruto",
    "dragon ball",
    "jujutsu kaisen",
    "hunter x hunter",
    "bleach",
    "demon slayer",
    "code geass",
    "death note",
    "attack on titan",
    "my hero academia",
    "jojo",
    "baki",
    "konosuba",
    "seven deadly sins",
    "one punch man",
    "mob psycho",
    "yu-gi-oh",
    "berserk",
    "frieren",
    "ghibli",
    "anime",
)

POKEMON_QUERY_NAMES = {
    "pikachu",
    "charizard",
    "mewtwo",
    "gengar",
    "lucario",
    "eevee",
    "snorlax",
    "greninja",
    "rayquaza",
    "bulbasaur",
    "squirtle",
}

ABSTRACT_GAG_PHRASES = (
    "alarm never goes off",
    "friends bail",
    "clipping toenails",
    "clipping nails",
    "pay 'n' spray",
    "out-of-syllabus",
    "out of syllabus",
    "two voldemorts",
    "empty seat",
    "reply all",
    "pushed directly to main",
    "pushing to main",
    "drops production",
    "burns boiled water",
    "microwaves fish",
    "starts a bunker civil war",
    "postponed by 1 full week",
    "zero relatives recognize",
    "all 6 friends actually make it",
    "squeaky clown shoes",
    "controller disconnects",
    "hidden phase 3",
    "surprise 2:00 am",
    "for 5 mins",
    "hello? anyone there",
)

STOPWORDS = {
    "the",
    "and",
    "for",
    "with",
    "your",
    "from",
    "into",
    "over",
    "that",
    "this",
    "just",
    "only",
    "who",
    "all",
    "not",
    "get",
    "got",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "ten",
    "man",
    "guy",
    "boy",
    "girl",
    "photo",
    "image",
    "close",
    "mode",
    "era",
}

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


# >>> NORMALIZATION & CROSS-PACK DEDUPE CACHE
def normalize_key(text: str) -> str:
    stripped = re.sub(r"\([^)]*\)", " ", text)
    stripped = stripped.lower()
    stripped = re.sub(r"[^a-z0-9]+", " ", stripped).strip()
    return stripped


def meaningful_tokens(text: str) -> set[str]:
    norm = normalize_key(text)
    return {tok for tok in norm.split() if len(tok) >= 3 and tok not in STOPWORDS}


def is_abstract_gag_item(name: str, query: str) -> bool:
    hay = f"{name} {query}".lower()
    if any(phrase in hay for phrase in ABSTRACT_GAG_PHRASES):
        return True
    if len(name.split()) > 7:
        return True
    return False


def build_local_reuse_cache(catalog: list[dict[str, Any]]) -> dict[str, Path]:
    cache: dict[str, Path] = {}
    for pack in catalog:
        storage_key = pack.get("storageKey") or pack["id"]
        pack_dir = CARDS_DIR / storage_key
        if not pack_dir.exists():
            continue
        for item in pack.get("items", []):
            file_path = pack_dir / f"{item['id']}.webp"
            if not file_path.exists():
                continue
            for raw in (item.get("id", ""), item.get("name", ""), item.get("imageQuery", "")):
                key = normalize_key(str(raw))
                if key and len(key) >= 3 and key not in cache:
                    cache[key] = file_path
    return cache


def register_in_cache(cache: dict[str, Path], item: dict[str, Any], file_path: Path) -> None:
    for raw in (item.get("id", ""), item.get("name", ""), item.get("imageQuery", "")):
        key = normalize_key(str(raw))
        if key and len(key) >= 3 and key not in cache:
            cache[key] = file_path


def find_reusable_local(cache: dict[str, Path], item: dict[str, Any]) -> Path | None:
    for raw in (item.get("name", ""), item.get("imageQuery", ""), item.get("id", "")):
        key = normalize_key(str(raw))
        if key and len(key) >= 3 and key in cache:
            candidate = cache[key]
            if candidate.exists():
                return candidate
    return None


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

        if resp.status_code in (429, 503):
            retry_after = resp.headers.get("Retry-After")
            sleep_for = float(retry_after) if retry_after and retry_after.isdigit() else delay
            time.sleep(min(sleep_for, 15.0))
            delay *= 2
            continue

        if resp.status_code in (500, 502, 504) and attempt < 2:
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
    resp = throttled_request("GET", url, host_key="download", min_interval=0.15)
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
    raw = query.strip().lower().replace("pokemon", "").strip()
    slug = raw.replace(" ", "-")
    slug = POKEMON_SLUG_FIXES.get(slug, slug)
    slug = re.sub(r"[^a-z0-9-]", "", slug)
    if not slug:
        return None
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
    cleaned_name = re.sub(r"\([^)]*\)", "", card_name).strip()
    candidates = [cleaned_name, query.strip(), card_name.strip()]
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
        min_interval=0.35,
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
        min_interval=0.35,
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


def fetch_wikimedia_commons(query: str, *, strict_overlap: bool = False) -> str | None:
    resp = throttled_request(
        "GET",
        "https://commons.wikimedia.org/w/api.php",
        host_key="wikimedia",
        min_interval=0.35,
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
    q_tokens = meaningful_tokens(query)
    try:
        pages = resp.json().get("query", {}).get("pages", {})
        sorted_pages = sorted(pages.values(), key=lambda p: p.get("index", 999))
        for page in sorted_pages:
            title_lower = str(page.get("title", "")).lower()
            if any(tok in title_lower for tok in EXCLUDED_COMMONS_TOKENS):
                continue
            if strict_overlap and q_tokens:
                t_tokens = meaningful_tokens(title_lower)
                overlap = len(q_tokens & t_tokens)
                required = 2 if len(q_tokens) >= 3 else 1
                if overlap < required:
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


def is_anime_scenario_query(query: str) -> bool:
    q = query.lower()
    return any(hint in q for hint in ANIME_QUERY_HINTS)


def is_pokemon_scenario_query(name: str, query: str) -> bool:
    hay = f"{name} {query}".lower()
    if "pokemon" in hay:
        return True
    first = normalize_key(name).split(" ")[0] if normalize_key(name) else ""
    return first in POKEMON_QUERY_NAMES


def resolve_image_url(
    pack: dict[str, Any],
    item: dict[str, Any],
    tmdb_key: str | None,
) -> tuple[str | None, str]:
    pack_id = pack["id"]
    pack_kind = pack.get("packKind", "entity_pool")
    is_scenario = pack_kind in ("budget_scenario", "case_scenario")
    query = str(item.get("imageQuery") or item["name"])
    name = str(item["name"])

    if pack_id in POKEMON_PACKS or item.get("imageFit") == "contain":
        url = fetch_pokeapi(query)
        if url:
            return url, "pokeapi"

    if is_scenario and is_pokemon_scenario_query(name, query):
        url = fetch_pokeapi(name)
        if url:
            return url, "pokeapi-scenario"

    if pack_id in ANILIST_CHARACTER_PACKS:
        url = fetch_anilist_character(query, name)
        if url:
            return url, "anilist-char"

    if is_scenario and is_anime_scenario_query(query):
        url = fetch_anilist_character(query, name)
        if url:
            return url, "anilist-scenario"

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

    # Skip fuzzy search fallbacks on pure comedic/situational scenario gag cards.
    if is_scenario and is_abstract_gag_item(name, query):
        return None, "svg_fallback"

    if not is_scenario:
        url = fetch_wikipedia_search(query)
        if url:
            return url, "wiki-search"

    if query.strip().lower() != name.strip().lower():
        clean_name = re.sub(r"\([^)]*\)", "", name).strip()
        if clean_name:
            url = fetch_wikipedia_rest(clean_name)
            if url:
                return url, "wiki-rest-name"

    url = fetch_wikimedia_commons(query, strict_overlap=is_scenario)
    if url:
        return url, "commons"

    return None, "svg_fallback" if is_scenario else "missing"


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
    storage_key = pack.get("storageKey") or pack["id"]
    pack_dir = CARDS_DIR / storage_key
    if not pack_dir.exists():
        return False

    ordered = sorted(pack.get("items", []), key=lambda x: x.get("priorityRank", 3))
    chosen: list[Path] = []
    for item in ordered:
        candidate = pack_dir / f"{item['id']}.webp"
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


# >>> AUDIT CONTACT SHEET GENERATOR (ALL 78 PACKS)
def generate_audit_html(
    catalog: list[dict[str, Any]],
    fallback_reasons: dict[str, str],
) -> dict[str, Any]:
    total_cards = 0
    total_present = 0
    total_bytes = 0
    missing_entries: list[dict[str, str]] = []
    sections: list[str] = []

    counts_by_kind = {"entity_pool": 0, "budget_scenario": 0, "case_scenario": 0}
    optgroups: dict[str, list[str]] = {
        "entity_pool": [],
        "budget_scenario": [],
        "case_scenario": [],
    }

    for pack in catalog:
        pack_kind = pack.get("packKind", "entity_pool")
        counts_by_kind[pack_kind] = counts_by_kind.get(pack_kind, 0) + 1
        storage_key = pack.get("storageKey") or pack["id"]
        pack_name = pack["name"]
        pack_dir = CARDS_DIR / storage_key
        pack_present = 0
        card_html_parts: list[str] = []

        for item in pack.get("items", []):
            total_cards += 1
            file_path = pack_dir / f"{item['id']}.webp"
            exists = file_path.exists()
            if exists:
                total_present += 1
                pack_present += 1
                total_bytes += file_path.stat().st_size
                rel = f"../public/cards/{storage_key}/{item['id']}.webp"
                preview = f'<img src="{html.escape(rel)}" alt="{html.escape(item["name"])}" loading="lazy" />'
                badge = '<span class="ok">OK</span>'
                cls = "card present"
            else:
                reason = fallback_reasons.get(f"{storage_key}/{item['id']}", "missing")
                missing_entries.append(
                    {
                        "packKind": pack_kind,
                        "storageKey": storage_key,
                        "cardId": item["id"],
                        "name": item["name"],
                        "imageQuery": item.get("imageQuery", ""),
                        "reason": reason,
                    }
                )
                preview = '<div class="miss-box">SVG</div>'
                label = "SVG FALLBACK" if reason == "svg_fallback" else "MISSING (SVG)"
                badge = f'<span class="miss">{label}</span>'
                cls = "card missing"

            card_html_parts.append(
                f'<div class="{cls}">'
                f'{preview}'
                f'<div class="meta">'
                f'<div class="name">{html.escape(item["name"])}</div>'
                f'<div class="slug">{html.escape(item["id"])}</div>'
                f'<div class="query">{html.escape(item.get("imageQuery", ""))}</div>'
                f'{badge}'
                f'</div></div>'
            )

        kind_label = "CLASSIC" if pack_kind == "entity_pool" else "BUDGET" if pack_kind == "budget_scenario" else "CASES"
        optgroups.setdefault(pack_kind, []).append(
            f'<option value="{html.escape(storage_key)}">{html.escape(pack_name)} ({pack_present}/{len(pack["items"])})</option>'
        )
        sections.append(
            f'<section id="pack-{html.escape(storage_key)}" class="pack" data-kind="{html.escape(pack_kind)}">'
            f'<h2>{html.escape(pack_name)} <span class="kind">{kind_label}</span> <span class="count">{pack_present} / {len(pack["items"])}</span></h2>'
            f'<div class="grid">{"".join(card_html_parts)}</div>'
            f'</section>'
        )

    size_mb = total_bytes / (1024 * 1024)
    select_html = (
        f'<optgroup label="Classic ({counts_by_kind["entity_pool"]})">{"".join(optgroups["entity_pool"])}</optgroup>'
        f'<optgroup label="Budget Builder ({counts_by_kind["budget_scenario"]})">{"".join(optgroups["budget_scenario"])}</optgroup>'
        f'<optgroup label="Pick A Case ({counts_by_kind["case_scenario"]})">{"".join(optgroups["case_scenario"])}</optgroup>'
    )
    page = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Blind Deck 78-Pack Image Audit</title>
<style>
  body {{ margin:0; font-family: system-ui, sans-serif; background:#121110; color:#f5f0e6; }}
  header {{ position:sticky; top:0; z-index:10; background:#1b1917; border-bottom:1px solid #332e29; padding:12px 20px; display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; }}
  .stats {{ font-family: ui-monospace, monospace; font-size:12px; }}
  .tabs {{ display:flex; gap:6px; flex-wrap:wrap; }}
  button, select {{ background:#24211e; color:#f5f0e6; border:1px solid #4a433b; border-radius:8px; padding:6px 10px; font-size:11px; cursor:pointer; font-family:ui-monospace, monospace; }}
  button.tab.active {{ background:#f5f0e6; border-color:#f5f0e6; color:#141210; font-weight:700; }}
  button#toggleMissing.active {{ background:#ef4444; border-color:#ef4444; color:#fff; font-weight:700; }}
  main {{ padding:16px 20px 60px; max-width:1400px; margin:0 auto; }}
  h2 {{ margin:24px 0 10px; font-size:17px; display:flex; gap:8px; align-items:center; flex-wrap:wrap; }}
  .kind {{ font-family:ui-monospace, monospace; font-size:10px; background:#2b2621; padding:2px 6px; border-radius:5px; color:#a8a095; }}
  .count {{ font-family:ui-monospace, monospace; font-size:11px; background:#24211e; padding:2px 8px; border-radius:6px; color:#f5c438; }}
  .grid {{ display:grid; grid-template-columns:repeat(auto-fill, minmax(156px, 1fr)); gap:10px; }}
  .card {{ background:#1b1917; border:1px solid #2c2723; border-radius:10px; overflow:hidden; display:flex; flex-direction:column; }}
  .card img {{ width:128px; height:128px; object-fit:cover; margin:8px auto 0; border-radius:8px; background:#0f0e0d; }}
  .miss-box {{ width:128px; height:128px; margin:8px auto 0; border-radius:8px; background:#231818; border:1px dashed #6e685f; display:flex; align-items:center; justify-content:center; font-size:11px; color:#a8a095; font-weight:700; }}
  .meta {{ padding:8px; font-size:11px; display:flex; flex-direction:column; gap:2px; }}
  .name {{ font-weight:700; font-size:12px; }}
  .slug, .query {{ font-family:ui-monospace, monospace; color:#a8a095; font-size:10px; word-break:break-word; }}
  .ok {{ margin-top:4px; align-self:flex-start; background:#14532d; color:#86efac; padding:1px 6px; border-radius:4px; font-size:9px; font-weight:700; }}
  .miss {{ margin-top:4px; align-self:flex-start; background:#2b2621; color:#d6d3d1; padding:1px 6px; border-radius:4px; font-size:9px; font-weight:700; }}
  body.missing-only .card.present {{ display:none; }}
  section.pack.hidden {{ display:none; }}
</style>
</head>
<body>
<header>
  <div class="stats">Fetched: <strong>{total_present} / {total_cards}</strong> | Disk: <strong>{size_mb:.2f} MB</strong> | Fallback/Missing: <strong>{len(missing_entries)}</strong></div>
  <div class="tabs">
    <button class="tab active" data-filter="all" type="button">ALL ({len(catalog)})</button>
    <button class="tab" data-filter="entity_pool" type="button">CLASSIC ({counts_by_kind["entity_pool"]})</button>
    <button class="tab" data-filter="budget_scenario" type="button">BUDGET ({counts_by_kind["budget_scenario"]})</button>
    <button class="tab" data-filter="case_scenario" type="button">CASES ({counts_by_kind["case_scenario"]})</button>
  </div>
  <div style="display:flex; gap:8px; align-items:center;">
    <select id="jump" onchange="if(this.value) location.hash='pack-'+this.value">
      <option value="">Jump to pack...</option>
      {select_html}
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
  const tabs = document.querySelectorAll('button.tab');
  const packs = document.querySelectorAll('section.pack');
  tabs.forEach(tab => {{
    tab.addEventListener('click', () => {{
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const filter = tab.dataset.filter;
      packs.forEach(p => {{
        p.classList.toggle('hidden', filter !== 'all' && p.dataset.kind !== filter);
      }});
    }});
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
    parser = argparse.ArgumentParser(description="Fetch local 256x256 WebP card images for Blind Deck (78 packs).")
    parser.add_argument("--kind", default="all", help="Comma-separated kinds: all, entity_pool, budget_scenario, case_scenario")
    parser.add_argument("--pack", action="append", default=[], help="Pack id or storageKey(s), repeatable or comma-separated")
    parser.add_argument("--only-missing", action="store_true", default=True, help="Skip existing WebP files")
    parser.add_argument("--force", action="store_true", help="Overwrite existing WebP files")
    parser.add_argument("--limit", type=int, default=0, help="Max items per pack to fetch")
    parser.add_argument("--covers-only", action="store_true", help="Only rebuild _cover.webp collages and audit HTML")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not CATALOG_PATH.exists():
        print(f"Missing {CATALOG_PATH}. Run: npm run catalog:export", file=sys.stderr)
        return 1

    catalog: list[dict[str, Any]] = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    # Normalize legacy catalog shape if ever invoked on an older file.
    for p in catalog:
        if "items" not in p and "cards" in p:
            p["items"] = p["cards"]
        p.setdefault("storageKey", p["id"])
        p.setdefault("packKind", "entity_pool")

    allowed_kinds = {k.strip() for k in args.kind.split(",") if k.strip()}
    if "all" in allowed_kinds:
        allowed_kinds = {"entity_pool", "budget_scenario", "case_scenario"}

    requested: set[str] = set()
    for raw in args.pack:
        for item in raw.split(","):
            if item.strip():
                requested.add(item.strip())

    selected = [
        p
        for p in catalog
        if p["packKind"] in allowed_kinds
        and (not requested or p["id"] in requested or p["storageKey"] in requested)
    ]
    if not selected:
        print("No matching packs found.", file=sys.stderr)
        return 1

    tmdb_key = os.environ.get("TMDB_API_KEY") or None
    only_missing = False if args.force else args.only_missing
    reuse_cache = build_local_reuse_cache(catalog)
    fallback_reasons: dict[str, str] = {}

    fetched_total = 0
    reused_total = 0
    skipped_total = 0
    fallback_total = 0

    for pack in selected:
        storage_key = pack["storageKey"]
        if args.covers_only:
            ok = build_pack_cover(pack)
            print(f"[{storage_key}] cover={'OK' if ok else 'SKIP'}")
            continue

        items = pack["items"][: args.limit] if args.limit > 0 else pack["items"]
        pack_ok = 0
        pack_reuse = 0
        pack_skip = 0
        pack_fallback = 0

        for item in items:
            out_path = CARDS_DIR / storage_key / f"{item['id']}.webp"
            if only_missing and out_path.exists():
                pack_skip += 1
                continue

            reusable = find_reusable_local(reuse_cache, item)
            if reusable is not None and reusable.resolve() != out_path.resolve():
                out_path.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(reusable, out_path)
                pack_reuse += 1
                print(f"  [REUSE] {storage_key}/{item['id']} <- {reusable.parent.name}/{reusable.name}")
                continue

            url, source = resolve_image_url(pack, item, tmdb_key)
            if not url:
                pack_fallback += 1
                fallback_reasons[f"{storage_key}/{item['id']}"] = source
                print(f"  [SVG]   {storage_key}/{item['id']} ({source}: {item.get('imageQuery', '')})")
                continue

            raw_bytes = download_image_bytes(url)
            image_fit = str(item.get("imageFit") or pack.get("imageFit") or "center")
            if raw_bytes and save_webp_thumbnail(raw_bytes, out_path, image_fit):
                pack_ok += 1
                register_in_cache(reuse_cache, item, out_path)
                print(f"  [OK]    {storage_key}/{item['id']} <- {source}")
            else:
                pack_fallback += 1
                fallback_reasons[f"{storage_key}/{item['id']}"] = "svg_fallback"
                print(f"  [FAIL]  {storage_key}/{item['id']} <- {source} (invalid image)")

        build_pack_cover(pack)
        fetched_total += pack_ok
        reused_total += pack_reuse
        skipped_total += pack_skip
        fallback_total += pack_fallback
        print(
            f"[{storage_key}] ok={pack_ok} reused={pack_reuse} skip={pack_skip} fallback={pack_fallback}"
        )

    summary = generate_audit_html(catalog, fallback_reasons)
    print(
        f"\nReused locally: {reused_total} | Freshly fetched: {fetched_total} | "
        f"Skipped existing: {skipped_total} | Fallback SVG: {fallback_total}"
    )
    print(
        f"Audit: {summary['totalPresent']}/{summary['totalCards']} present ({summary['sizeMb']} MB)"
    )
    print(f"Audit HTML: {AUDIT_HTML_PATH}")
    print(f"Missing JSON: {MISSING_JSON_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
