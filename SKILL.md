---
name: notion-webclips-tagger
description: >
  Automatically classifies and tags untagged Notion Web Clips entries using
  the page title, URL, and scraped page content. Use this skill whenever the
  user wants to tag, categorise, or organise their Notion Web Clips database —
  including bulk backfills, catching newly added untagged clips, or re-running
  after a clipping session. Trigger on phrases like "tag my web clips",
  "update notion clips", "classify new clips", "auto-tag webclips", or any
  mention of organising/categorising their saved Notion clips.
---

# Notion Web Clips Auto-Tagger

Finds all Web Clips entries missing a Category or Tags, reads their title,
URL, and scraped page content, then uses Claude to assign the correct values
and writes them back to Notion. Safe to re-run — only touches items that are
still blank.

## Database details

- **Notion database:** Web Clips (`184ba7de6b324b25b2e13373d90fe6fc`)
- **Data source (collection):** `4824463a-26c7-4393-97ba-6200e7550835`

### Category (pick exactly one)

| Value | When to use |
|-------|-------------|
| `Tools` | Software, apps, services, libraries, frameworks, plugins — things you *use* |
| `Resources` | Articles, guides, tutorials, references, newsletters, courses — things you *read/learn from* |
| `Inspiration` | Portfolios, showcases, award sites, creative work, design galleries — things that *inspire* |

### Tags (pick all that apply from this fixed list)

`AI` `Guide` `3D` `Feature` `Audio` `Pricing` `Design` `Plugin` `Free`
`Code` `Webflow` `Marketing` `SEO` `Integration` `Template` `Productivity`
`Article` `Shareable` `AR` `Figma` `Animation` `Music Video` `IxD`

> **Never invent new tags.** Only use values from the list above.

## How to run

Execute the tagger script:

```bash
cd notion-webclips-tagger
node scripts/tagger.js
```

The script will:
1. Query Notion for all entries where Category or Tags is empty
2. For each entry, extract a clean text snippet from the scraped page content
3. Call Claude to classify category + tags
4. Write the results back to Notion
5. Print a summary of what was updated

## Environment variables required

Create a `.env` file in the skill root (see `.env.example`):

```
NOTION_TOKEN=secret_...
ANTHROPIC_API_KEY=sk-ant-...
```

**Getting your Notion token:**
1. Go to https://www.notion.so/my-integrations
2. Create a new integration (or use an existing one)
3. Copy the "Internal Integration Token"
4. Share your Web Clips database with that integration (open the DB → ⋯ → Connections)

## Content extraction rules

The script strips all images, markdown image syntax, URLs, and HTML tags from
scraped content, then takes the first **400 words** of the remaining plain
text. This gives Claude enough context to classify accurately without wasting
tokens on boilerplate or visual noise.

## Classification prompt strategy

Each item is classified independently with a focused prompt that includes:
- The page title
- The domain (extracted from URL)
- The 400-word plain text snippet
- The full category definitions and tag list

Claude is instructed to return JSON only — no explanation — so parsing is
reliable and fast.

## Re-running safely

The script filters to items where **Category IS NULL or Tags IS empty**.
Items that already have both populated are skipped entirely. Run it as often
as you like after adding new clips.
