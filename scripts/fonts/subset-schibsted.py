"""
Splits Schibsted Grotesk's latin web font into a core file and a rest file.

Every cold page load downloaded the whole latin file (46,752 bytes), in the same window as the page's JavaScript, though
most of its characters are accented letters and signs that Fullshift's own pages never show. The core file holds ASCII
and the few other characters the pages do show (SITE_CHARACTERS below, with where each is shown); the rest file holds
the remainder of the latin face. client/index.html gives each its own unicode-range, so a page downloads the rest file
only when it shows one of its characters (a company name with "ü", say).

Only characters are dropped. Every glyph's outline, every weight (the wght axis stays 400-900), the metrics, the hinting,
the name table and all OpenType features (kerning, tnum, frac, ...) are kept for the characters each file holds; the
script checks the outlines and advances of every character in both files against the source at the weights the CSS uses.

Source: client/src/assets/fonts/schibsted-grotesk-latin-wght-normal.woff2, the latin file of
@fontsource-variable/schibsted-grotesk 5.3.1 as vendored (227 characters, 287 glyphs). It stays in the repository as the
source and no page loads it. The font is under the SIL Open Font License 1.1 with no Reserved Font Name, so the subsets
keep the name (client/public/licenses/fonts/).

Writes (overwriting):
  client/src/assets/fonts/schibsted-grotesk-latin-core-wght-normal.woff2
  client/src/assets/fonts/schibsted-grotesk-latin-rest-wght-normal.woff2
and prints the two unicode-range values for the @font-face rules in client/index.html. client/tests/webFontFaces.test.ts
checks those rules and both files' characters.

Requires exactly fonttools 4.69.1 and brotli 1.2.1: other versions write other bytes, so the script refuses them. Install
them in a venv inside the ignored output/ directory, not globally, and run it from the repository root:

  python3 -I -m venv output/fonts-venv
  output/fonts-venv/bin/python -I -m pip install fonttools==4.69.1 brotli==1.2.1
  nice -n 19 output/fonts-venv/bin/python -I scripts/fonts/subset-schibsted.py
"""
import sys
from pathlib import Path

PINNED = {"fonttools": "4.69.1", "brotli": "1.2.1"}

ROOT = Path(__file__).resolve().parents[2]
FONTS = ROOT / "client" / "src" / "assets" / "fonts"
SOURCE = FONTS / "schibsted-grotesk-latin-wght-normal.woff2"
CORE_OUT = FONTS / "schibsted-grotesk-latin-core-wght-normal.woff2"
REST_OUT = FONTS / "schibsted-grotesk-latin-rest-wght-normal.woff2"

# The latin face's unicode-range as @fontsource-variable/schibsted-grotesk 5.3.1 declares it, and as client/index.html
# declared it before the split. The core and rest faces together cover exactly this, with no overlap.
LATIN_RANGE = ("U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,"
               "U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD")

# All of ASCII, control characters included (the source maps U+000D; the rest are absent from it).
ASCII = set(range(0x00, 0x80))

# The non-ASCII characters of the latin face that Fullshift's own pages show, found in the user-visible strings of
# client/src (JSX text, string literals that render, CSS content), the server's page text and the prerendered pages
# (2026-12-12). Characters that appear only in regular expressions, look-alike tables, parsing tables, PDF tables or
# comments are not listed: "‘", "•", "£", "€", "ñ", "′" and "″" among them.
SITE_CHARACTERS = {
    0x00A9: "© the footer of every page (AppShell.tsx, MinimalSiteLayout.tsx); © OpenStreetMap (LocationAutocomplete.tsx)",
    0x00B0: "° the success thresholds on a site's job page (server/utils/websiteOwnerSuccessConfirmation.ts rows, "
            "shown by SuccessThresholds.tsx)",
    0x00B7: "· separators in about 30 components and server/utils/publicJobPageHtml.ts; CSS content on /jobs (partners.css)",
    0x00D7: "× the example job on /post and /contact/site-operator (16 × 12 × 10 inches, SiteCaptureStart.tsx); "
            "finalTerms.ts; DeploymentEmbodimentShortlist.tsx",
    0x00E9: "é Café on /jobs and the example jobs (publicCopy.ts, exampleClips.ts, RobotScene.tsx)",
    0x2013: "– ranges in the job forms' answers (2–10 kg, $50K–$250K: siteTaskQualification.ts, robotTeamQualification.ts)",
    0x2014: "— sentences across the site (WorkspaceSetup.tsx, CaptureRecorder.tsx, TaskBriefReview.tsx, ...)",
    0x2019: "’ &rsquo; and ’ in copy across the site; the home page and /privacy",
    0x201C: "“ quotations; /privacy and /terms",
    0x201D: "” quotations; /privacy and /terms",
    0x2026: "… Loading…, Saving… and the like on most pages; /companies",
    0x2039: "‹ Back links (Bare.tsx BareBack)",
    0x203A: "› menu and link arrows (Bare.tsx, bare.css, admin.css)",
    0x2212: "− the open marker of every fold (CSS content \"\\2212\" in bare-public.css and others)",
}

# The combining marks the latin face covers. They sit on the ASCII letters before them, and a mark shaped from one file
# cannot sit on a letter from another, so they stay in the core file with the letters ("e" + U+0308 is an "ë").
COMBINING_MARKS = {0x0304: "combining macron", 0x0308: "combining diaeresis"}

# The weights the site's CSS uses, and the axis ends: outlines and advances are checked at each.
CHECKED_WEIGHTS = (400, 500, 600, 660, 700, 760, 900)


def refuse(message):
    sys.exit(f"subset-schibsted.py: {message}")


def check_versions():
    try:
        import brotli
        import fontTools
    except ImportError as error:
        refuse(f"{error.name} is not installed. Install the pinned versions in a venv (see this script's header).")
    found = {"fonttools": fontTools.version, "brotli": brotli.version}
    if found != PINNED:
        refuse(f"found {found}, need {PINNED}: other versions write other bytes. Install the pinned versions in a venv "
               "(see this script's header).")


def parse_range(value):
    points = set()
    for part in value.split(","):
        low, _, high = part.strip().removeprefix("U+").partition("-")
        points.update(range(int(low, 16), int(high or low, 16) + 1))
    return points


def format_range(points):
    runs, ordered = [], sorted(points)
    for point in ordered:
        if runs and point == runs[-1][1] + 1:
            runs[-1][1] = point
        else:
            runs.append([point, point])
    return ",".join(f"U+{low:04X}" if low == high else f"U+{low:04X}-{high:04X}" for low, high in runs)


def subset_options():
    from fontTools import subset
    options = subset.Options()
    options.layout_features = ["*"]  # every feature, tnum and pnum included (the default list leaves them out)
    options.name_IDs = ["*"]  # the whole name table: copyright, licence URL, axis and instance names
    options.name_languages = ["*"]
    options.name_legacy = True
    options.notdef_outline = True  # .notdef keeps its outline, like every other glyph
    options.harfbuzz_repacker = False  # the same bytes whether or not uharfbuzz happens to be installed
    options.flavor = "woff2"
    return options


def write_subset(unicodes, path):
    from fontTools import subset
    options = subset_options()
    font = subset.load_font(str(SOURCE), options)  # as pyftsubset loads it: the head table's timestamp is kept
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=sorted(unicodes))
    subsetter.subset(font)
    subset.save_font(font, str(path), options)


def drawn(font, char, weight):
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    glyph_set = font.getGlyphSet(location={"wght": weight})
    glyph = glyph_set[font.getBestCmap()[char]]
    pen = DecomposingRecordingPen(glyph_set)
    glyph.draw(pen)
    return glyph.width, pen.value


def check_output(path, expected, source):
    from fontTools.ttLib import TTFont
    font = TTFont(path)
    chars = set(font.getBestCmap())
    if chars != expected:
        refuse(f"{path.name} holds {format_range(chars ^ expected)} differently from what was asked.")
    for tag in ("hhea", "OS/2", "head", "fvar", "avar", "STAT", "MVAR", "HVAR", "gvar", "GSUB", "GPOS", "GDEF", "gasp", "prep"):
        if tag in source and tag not in font:
            refuse(f"{path.name} lost its {tag} table.")
    axes = [(axis.axisTag, axis.minValue, axis.defaultValue, axis.maxValue) for axis in font["fvar"].axes]
    if axes != [(axis.axisTag, axis.minValue, axis.defaultValue, axis.maxValue) for axis in source["fvar"].axes]:
        refuse(f"{path.name} has axes {axes}, not the source's.")
    for attr in ("ascent", "descent", "lineGap"):
        if getattr(font["hhea"], attr) != getattr(source["hhea"], attr):
            refuse(f"{path.name} has another hhea {attr}.")
    for attr in ("sTypoAscender", "sTypoDescender", "sTypoLineGap", "usWinAscent", "usWinDescent", "fsSelection"):
        if getattr(font["OS/2"], attr) != getattr(source["OS/2"], attr):
            refuse(f"{path.name} has another OS/2 {attr}.")
    if font["head"].unitsPerEm != source["head"].unitsPerEm:
        refuse(f"{path.name} has another unitsPerEm.")
    for weight in CHECKED_WEIGHTS:
        for char in sorted(expected):
            if drawn(font, char, weight) != drawn(source, char, weight):
                refuse(f"{path.name}: U+{char:04X} at wght {weight} is drawn or spaced differently from the source.")


def main():
    check_versions()
    from fontTools.ttLib import TTFont
    source = TTFont(SOURCE)
    source_chars = set(source.getBestCmap())
    latin = parse_range(LATIN_RANGE)
    for char in {**SITE_CHARACTERS, **COMBINING_MARKS}:
        if char not in latin or char not in source_chars:
            refuse(f"U+{char:04X} is listed for the core file, but the source's latin face does not hold it. "
                   "A character the latin file lacks belongs in neither file: take it off the list.")
    core_chars = ASCII | set(SITE_CHARACTERS) | set(COMBINING_MARKS)
    # The rest file: every character the source holds in the latin range that the core file does not take. The core
    # face's range is everything else in the latin range, so the code points the source lacks (U+202F, U+200B, ...)
    # never make a page download the rest file: the browser falls back from the core file, as it did from the latin one.
    rest_range = (source_chars & latin) - core_chars
    core_range = latin - rest_range
    core_unicodes = source_chars & core_range
    write_subset(core_unicodes, CORE_OUT)
    write_subset(rest_range, REST_OUT)
    check_output(CORE_OUT, core_unicodes, source)
    check_output(REST_OUT, rest_range, source)
    if core_range & rest_range or core_range | rest_range != latin:
        refuse("the two ranges do not split the latin range exactly.")
    print(f"source {SOURCE.relative_to(ROOT)}: {SOURCE.stat().st_size} bytes, {len(source_chars & latin)} characters "
          "in the latin range")
    for path, chars in ((CORE_OUT, core_unicodes), (REST_OUT, rest_range)):
        print(f"{path.relative_to(ROOT)}: {path.stat().st_size} bytes, {len(chars)} characters, "
              f"{len(TTFont(path).getGlyphOrder())} glyphs")
    print(f"core unicode-range: {format_range(core_range)}")
    print(f"rest unicode-range: {format_range(rest_range)}")


if __name__ == "__main__":
    main()
