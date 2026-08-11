import json, os

SRC = r"D:\workspaces\website\audio-extractor\src\pages"

pages = {
    "batch.astro": {
        "breadcrumb": "Batch Audio Extractor",
        "path": "/batch/",
    },
    "to-mp3.astro": {
        "breadcrumb": "Video to MP3 Converter",
        "path": "/to-mp3/",
    },
    "formats.astro": {
        "breadcrumb": "Audio File Formats Guide",
        "path": "/formats/",
    },
}

for filename, meta in pages.items():
    filepath = os.path.join(SRC, filename)
    with open(filepath, "r", encoding="utf-8") as f:
        content = f.read()

    bc = json.dumps({
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Home", "item": "https://audioextractor.tools/"},
            {"@type": "ListItem", "position": 2, "name": meta["breadcrumb"], "item": "https://audioextractor.tools" + meta["path"]},
        ],
    }, ensure_ascii=False)

    schema_block = '\n    <script type="application/ld+json" set:html=\'' + bc + '\' />\n'

    marker = '<main class="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-16">\n    <a href="/"'
    replacement = '<main class="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-16">' + schema_block + '    <a href="/"'

    if marker in content:
        content = content.replace(marker, replacement)
        with open(filepath, "w", encoding="utf-8") as f:
            f.write(content)
        print(f"OK: {filename}")
    else:
        print(f"SKIP: {filename} (marker not found)")

print("Done")
