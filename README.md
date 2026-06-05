# Notion Web Clips Auto-Tagger

Automatically classifies and renames unprocessed entries in a Notion Web Clips database using Claude. Reads each clip's title, URL, and scraped page content, assigns a category and tags, and optionally rewrites the title to something more scannable — then writes everything back to Notion.

Safe to re-run — only touches items that still need processing.

## How it works

**Classification** assigns each clip a category and tags based on its content:

- **Category** (one): `Tools` · `Resources` · `Inspiration`
- **Tags** (all that apply): `AI` `Guide` `3D` `Feature` `Audio` `Pricing` `Design` `Plugin` `Free` `Code` `Webflow` `Marketing` `SEO` `Integration` `Template` `Productivity` `Article` `Shareable` `AR` `Figma` `Animation` `Music Video` `IxD`

**Renaming** replaces the scraped page title with a concise 5–10 word description — useful when the original title is a site name or clickbait rather than a description of the content. A `Renamed` checkbox property in Notion tracks which clips have been renamed so they're never reprocessed.

Both operations are idempotent: clips with an existing category, tags, or `Renamed = true` are skipped.

## Notion setup

1. Create a Notion integration at [notion.so/my-integrations](https://www.notion.so/my-integrations) and copy the token.
2. Open your Web Clips database → `...` menu → **Connections** → add your integration.
3. Add a **Checkbox property named `Renamed`** to the database. This tracks which clips have had their title improved. All existing clips default to unchecked and will be picked up on the first rename run.

## Installation

```
npm install
```

Copy `.env.example` to `.env` and fill in your keys:

```
NOTION_TOKEN=...
ANTHROPIC_API_KEY=...
```

## Usage

**Web UI** — the easiest way to run operations:

```
npm run server
```

Open [http://localhost:3000](http://localhost:3000). The interface shows live counts of untagged and unrenamed clips and lets you trigger any operation with a button. Output streams in real time as each clip is processed.

**CLI** — for scripting or running without a browser:

```
npm start              # classify untagged clips
npm run rename         # rename all unrenamed clips
npm run all            # classify + rename untagged clips (one pass)
```
